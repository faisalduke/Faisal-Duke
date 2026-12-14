import json
import sqlite3

import pytest
from fastapi.testclient import TestClient

from app import db, jobs
from app.main import app
from app.platforms import base


class FakePlatform(base.Platform):
    name, label, can_text, can_comments = "threads", "Threads", True, True
    published = []
    replies = []

    def __init__(self, brand, brand_label):
        self.brand, self.brand_label = brand, brand_label
        self.followers, self.inbox = 100, []

    def configured(self): return True
    def fetch_stats(self, acc): return {"followers": self.followers, "likes": 1}
    def fetch_inbox(self, acc): return list(self.inbox)
    def publish(self, acc, text, *a):
        self.published.append((self.brand, text))
        return {"id": "1", "url": "https://threads.net/1"}
    def reply(self, acc, item, text): self.replies.append((self.brand, item["external_id"], text))


@pytest.fixture
def client(monkeypatch):
    fakes = [FakePlatform("deuk", "Deuk Gastronomy"), FakePlatform("faisal", "Faisal Duke")]
    FakePlatform.published, FakePlatform.replies = [], []
    allp = lambda brand=None: [f for f in fakes if brand in (None, "", "all", f.brand)]
    getp = lambda brand, name: next(f for f in fakes if f.brand == brand)
    import app.main as main
    for mod in (jobs, main):
        monkeypatch.setattr(mod, "all_platforms", allp)
        monkeypatch.setattr(mod, "get_platform", getp)
    monkeypatch.setattr(jobs, "start_scheduler", lambda: type("S", (), {"shutdown": lambda *a, **k: None})())
    with TestClient(app, base_url="https://testserver") as c:
        with db.connect() as conn:
            for t in ("accounts", "posts", "stats", "inbox", "alerts"):
                conn.execute(f"DELETE FROM {t}")
        db.save_account("deuk", "threads", account_id="1", username="deuk", access_token="t")
        db.save_account("faisal", "threads", account_id="2", username="faisalduke", access_token="t")
        c.fakes = fakes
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


def test_all_pages_render_for_each_brand(client):
    login(client)
    for brand in ("all", "deuk", "faisal"):
        client.get(f"/brand/{brand}")
        for path in ("/", "/compose", "/posts", "/inbox", "/alerts", "/accounts"):
            r = client.get(path)
            assert r.status_code == 200, (brand, path)
    assert "Faisal Duke" in client.get("/").text


def test_publish_now_to_both_brands(client):
    login(client)
    r = client.post("/compose", data={"text": "Hello", "platforms": ["deuk/threads", "faisal/threads"],
                                      "when": "now"})
    assert r.status_code == 200
    assert sorted(FakePlatform.published) == [("deuk", "Hello"), ("faisal", "Hello")]
    with db.connect() as conn:
        post = conn.execute("SELECT * FROM posts").fetchone()
    assert post["status"] == "published"
    assert set(json.loads(post["results"])) == {"deuk/threads", "faisal/threads"}


def test_schedule_then_publish_when_due(client):
    login(client)
    client.post("/compose", data={"text": "Later", "platforms": ["faisal/threads"], "when": "later",
                                  "scheduled_at": "2020-01-01T09:00"})
    assert FakePlatform.published == []
    jobs.publish_due()  # the date is in the past, so it is due
    assert FakePlatform.published == [("faisal", "Later")]


def test_compose_rejects_bad_file(client):
    login(client)
    r = client.post("/compose", data={"text": "x", "platforms": ["deuk/threads"], "when": "now"},
                    files={"media": ("evil.exe", b"MZ", "application/octet-stream")})
    assert "must be .jpg" in r.text and FakePlatform.published == []


def test_media_is_public_but_no_path_traversal(client):
    from app.config import settings
    (settings.media_dir / "abc.jpg").write_bytes(b"img")
    assert client.get("/media/abc.jpg").content == b"img"
    assert client.get("/media/..%2Fsocialhub.db").status_code == 404


def test_sync_inbox_alerts_and_reply_per_brand(client):
    login(client)
    deuk, faisal = client.fakes
    faisal.inbox = [{"kind": "comment", "external_id": "old", "author": "a", "text": "nice"}]
    jobs.sync_all()  # first sync: existing comments are imported quietly
    faisal.followers = 80
    faisal.inbox.append({"kind": "comment", "external_id": "new", "author": "b", "text": "What's the price?"})
    jobs.sync_all()
    with db.connect() as conn:
        alerts = [dict(r) for r in conn.execute("SELECT brand, message FROM alerts")]
        item = conn.execute("SELECT id, brand FROM inbox WHERE external_id='new'").fetchone()
    assert item["brand"] == "faisal"
    assert any(a["brand"] == "faisal" and "Faisal Duke · Threads" in a["message"] and "price" in a["message"]
               for a in alerts)
    assert any("followers dropped by 20" in a["message"] for a in alerts)
    assert not any("nice" in a["message"] for a in alerts)
    client.post(f"/inbox/{item['id']}/reply", data={"text": "RM 500"})
    assert FakePlatform.replies == [("faisal", "new", "RM 500")]
    # brand switch filters the chart data and the inbox
    client.get("/brand/deuk")
    assert set(client.get("/api/stats").json()) == {"deuk/threads"}
    assert "What&#39;s the price?" not in client.get("/inbox?show=all").text
    client.get("/brand/faisal")
    assert "What&#39;s the price?" in client.get("/inbox?show=all").text


def test_migrates_old_single_brand_database(tmp_path, monkeypatch):
    from app.config import settings
    monkeypatch.setattr(settings, "data_dir", tmp_path)
    con = sqlite3.connect(tmp_path / "socialhub.db")
    con.executescript("""
        CREATE TABLE accounts (platform TEXT PRIMARY KEY, account_id TEXT, username TEXT, access_token TEXT,
            refresh_token TEXT, expires_at TEXT, extra TEXT DEFAULT '{}', connected_at TEXT);
        INSERT INTO accounts (platform, username, access_token) VALUES ('instagram', 'deuk', 'tok');
        CREATE TABLE posts (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL DEFAULT '', media_file TEXT,
            media_type TEXT, platforms TEXT NOT NULL, scheduled_at TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'scheduled', results TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL);
        INSERT INTO posts (platforms, results, scheduled_at, created_at)
            VALUES ('["instagram"]', '{"instagram": {"ok": true}}', 'x', 'x');
        CREATE TABLE stats (id INTEGER PRIMARY KEY AUTOINCREMENT, platform TEXT NOT NULL, taken_at TEXT NOT NULL,
            followers INTEGER, posts_count INTEGER, likes INTEGER, comments INTEGER, views INTEGER);
        INSERT INTO stats (platform, taken_at, followers) VALUES ('instagram', 'x', 5);
    """)
    con.commit(); con.close()
    db.init_db()
    assert db.get_account("deuk", "instagram")["access_token"] == "tok"
    with db.connect() as conn:
        assert conn.execute("SELECT brand, followers FROM stats").fetchone()[:] == ("deuk", 5)
        post = conn.execute("SELECT platforms, results FROM posts").fetchone()
    assert json.loads(post[0]) == ["deuk/instagram"] and "deuk/instagram" in json.loads(post[1])
