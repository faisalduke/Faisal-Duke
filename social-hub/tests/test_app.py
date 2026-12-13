import json

import pytest
from fastapi.testclient import TestClient

from app import db, jobs
from app.main import app
from app.platforms import base


class FakePlatform(base.Platform):
    name, label, can_text, can_comments = "threads", "Threads", True, True
    published = []
    replies = []

    def configured(self): return True
    def fetch_stats(self, acc): return {"followers": self.followers, "likes": 1}
    def fetch_inbox(self, acc): return list(self.inbox)
    def publish(self, acc, text, *a):
        self.published.append(text)
        return {"id": "1", "url": "https://threads.net/1"}
    def reply(self, acc, item, text): self.replies.append((item["external_id"], text))


@pytest.fixture
def client(monkeypatch):
    fake = FakePlatform()
    fake.followers, fake.inbox = 100, []
    FakePlatform.published, FakePlatform.replies = [], []
    monkeypatch.setattr(jobs, "all_platforms", lambda: [fake])
    monkeypatch.setattr(jobs, "get_platform", lambda n: fake)
    import app.main as main
    monkeypatch.setattr(main, "all_platforms", lambda: [fake])
    monkeypatch.setattr(main, "get_platform", lambda n: fake)
    monkeypatch.setattr(jobs, "start_scheduler", lambda: type("S", (), {"shutdown": lambda *a, **k: None})())
    with TestClient(app, base_url="https://testserver") as c:
        with db.connect() as conn:
            for t in ("accounts", "posts", "stats", "inbox", "alerts"):
                conn.execute(f"DELETE FROM {t}")
        db.save_account("threads", account_id="1", username="deuk", access_token="t")
        c.fake = fake
        yield c


def login(c):
    r = c.post("/login", data={"password": "test-password"}, follow_redirects=False)
    assert r.status_code == 303


def test_pages_need_login(client):
    for path in ("/", "/compose", "/posts", "/inbox", "/alerts", "/accounts", "/api/stats"):
        r = client.get(path, follow_redirects=False)
        assert r.status_code == 303 and r.headers["location"] == "/login", path


def test_wrong_password(client):
    assert client.post("/login", data={"password": "nope"}).status_code == 401


def test_all_pages_render(client):
    login(client)
    for path in ("/", "/compose", "/posts", "/inbox", "/alerts", "/accounts"):
        assert client.get(path).status_code == 200, path


def test_publish_now(client):
    login(client)
    r = client.post("/compose", data={"text": "Hello", "platforms": ["threads"], "when": "now"})
    assert r.status_code == 200 and FakePlatform.published == ["Hello"]
    with db.connect() as conn:
        post = conn.execute("SELECT * FROM posts").fetchone()
    assert post["status"] == "published" and json.loads(post["results"])["threads"]["ok"]


def test_schedule_then_publish_when_due(client):
    login(client)
    client.post("/compose", data={"text": "Later", "platforms": ["threads"], "when": "later",
                                  "scheduled_at": "2020-01-01T09:00"})
    assert FakePlatform.published == []
    with db.connect() as conn:
        assert conn.execute("SELECT status FROM posts").fetchone()[0] == "scheduled"
    jobs.publish_due()  # the date is in the past, so it is due
    assert FakePlatform.published == ["Later"]


def test_compose_rejects_bad_file(client):
    login(client)
    r = client.post("/compose", data={"text": "x", "platforms": ["threads"], "when": "now"},
                    files={"media": ("evil.exe", b"MZ", "application/octet-stream")})
    assert "must be .jpg" in r.text and FakePlatform.published == []


def test_media_is_public_but_no_path_traversal(client):
    from app.config import settings
    (settings.media_dir / "abc.jpg").write_bytes(b"img")
    assert client.get("/media/abc.jpg").content == b"img"
    assert client.get("/media/..%2Fsocialhub.db").status_code == 404


def test_sync_inbox_alerts_and_reply(client):
    login(client)
    fake = client.fake
    fake.inbox = [{"kind": "comment", "external_id": "old", "author": "a", "text": "nice"}]
    jobs.sync_all()  # first sync: existing comments are imported quietly
    fake.followers = 80
    fake.inbox.append({"kind": "comment", "external_id": "new", "author": "b", "text": "What's the price?"})
    jobs.sync_all()
    with db.connect() as conn:
        msgs = [r["message"] for r in conn.execute("SELECT message FROM alerts")]
        item = conn.execute("SELECT id FROM inbox WHERE external_id='new'").fetchone()
    assert any("price" in m for m in msgs)
    assert any("followers dropped by 20" in m for m in msgs)
    assert not any("nice" in m for m in msgs)
    client.post(f"/inbox/{item['id']}/reply", data={"text": "RM 500"})
    assert FakePlatform.replies == [("new", "RM 500")]
    stats = client.get("/api/stats").json()
    assert stats["threads"]["points"][-1]["followers"] == 80
