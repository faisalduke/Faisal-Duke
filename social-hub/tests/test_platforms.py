import json

import httpx
import pytest

from app.platforms import base
from app.platforms.instagram import Instagram
from app.platforms.linkedin import LinkedIn, LinkedInPersonal
from app.platforms.threads import Threads
from app.platforms.tiktok import TikTok


class FakeAPI:
    """Answers requests by (method, url-path substring) and records what was sent."""

    def __init__(self, routes):
        self.routes = routes
        self.calls = []

    def __call__(self, request: httpx.Request):
        self.calls.append(request)
        for (method, frag), reply in self.routes.items():
            if request.method == method and frag in str(request.url):
                status, body, *headers = reply if isinstance(reply, tuple) else (200, reply)
                return httpx.Response(status, json=body, headers=headers[0] if headers else None)
        return httpx.Response(404, json={"error": {"message": f"no route {request.method} {request.url}"}})


@pytest.fixture
def api(monkeypatch):
    def install(routes):
        fake = FakeAPI(routes)
        monkeypatch.setattr(base, "TRANSPORT", httpx.MockTransport(fake))
        monkeypatch.setattr(base.time, "sleep", lambda s: None)
        return fake
    return install


ACC = {"account_id": "111", "username": "deuk", "access_token": "tok", "refresh_token": "rt",
       "expires_at": None, "extra": {}}


def test_instagram_connect_and_publish_image(api):
    fake = api({
        ("POST", "api.instagram.com/oauth/access_token"): {"access_token": "short", "user_id": 111},
        ("GET", "graph.instagram.com/access_token"): {"access_token": "long", "expires_in": 5184000},
        ("GET", "/me?"): {"user_id": "111", "username": "deuk"},
        ("POST", "/111/media_publish"): {"id": "M1"},
        ("POST", "/111/media"): {"id": "C1"},
        ("GET", "/C1?"): {"status_code": "FINISHED"},
        ("GET", "/M1?"): {"permalink": "https://instagram.com/p/x"},
    })
    ig = Instagram()
    acc = ig.exchange_code("CODE")
    assert acc["access_token"] == "long" and acc["username"] == "deuk" and acc["expires_at"]
    res = ig.publish(ACC, "Hello", "/x.jpg", "image", "https://hub.example.com/media/x.jpg")
    assert res == {"id": "M1", "url": "https://instagram.com/p/x"}
    create = next(c for c in fake.calls if c.url.path.endswith("/111/media"))
    assert b"image_url=https%3A%2F%2Fhub.example.com%2Fmedia%2Fx.jpg" in create.content


def test_instagram_rejects_text_only():
    with pytest.raises(base.PlatformError, match="needs a photo or video"):
        Instagram().check_media("just text", None)


def test_instagram_inbox_skips_own_comments_and_reads_dms(api):
    api({
        ("GET", "/me/media"): {"data": [{"id": "M1", "comments_count": 2, "permalink": "p"}]},
        ("GET", "/M1/comments"): {"data": [
            {"id": "c1", "text": "price?", "username": "fan", "timestamp": "2026-01-01T00:00:00+0000"},
            {"id": "c2", "text": "thanks", "username": "deuk"}]},
        ("GET", "/me/conversations"): {"data": [{"messages": {"data": [
            {"id": "m1", "message": "hi", "from": {"id": "999", "username": "buyer"}},
            {"id": "m2", "message": "reply", "from": {"id": "111", "username": "deuk"}}]}}]},
    })
    items = Instagram().fetch_inbox(ACC)
    assert [(i["kind"], i["external_id"]) for i in items] == [("comment", "c1"), ("message", "m1")]


def test_threads_text_post_and_stats(api):
    fake = api({
        ("POST", "/111/threads_publish"): {"id": "T1"},
        ("POST", "/111/threads"): {"id": "C1"},
        ("GET", "/T1?"): {"permalink": "https://threads.net/t/1"},
        ("GET", "threads_insights"): {"data": [
            {"name": "followers_count", "total_value": {"value": 900}},
            {"name": "views", "values": [{"value": 10}, {"value": 15}]},
            {"name": "likes", "total_value": {"value": 7}}]},
    })
    t = Threads()
    assert t.publish(ACC, "hi", None, None, None)["url"] == "https://threads.net/t/1"
    create = next(c for c in fake.calls if c.url.path.endswith("/111/threads"))
    assert b"media_type=TEXT" in create.content
    assert t.fetch_stats(ACC) == {"followers": 900, "posts_count": None, "likes": 7, "comments": None, "views": 25}


def test_threads_char_limit():
    with pytest.raises(base.PlatformError, match="500"):
        Threads().check_media("x" * 501, None)


def test_tiktok_video_upload(api, tmp_path):
    video = tmp_path / "v.mp4"
    video.write_bytes(b"0" * 1000)
    fake = api({
        ("POST", "creator_info/query"): {"data": {"privacy_level_options": ["SELF_ONLY"]}, "error": {"code": "ok"}},
        ("POST", "video/init"): {"data": {"publish_id": "P1", "upload_url": "https://upload.tiktokapis.com/u"},
                                 "error": {"code": "ok"}},
        ("PUT", "upload.tiktokapis.com"): {},
    })
    res = TikTok().publish(ACC, "Kitchen tour", str(video), "video", None)
    assert res["id"] == "P1" and "private" in res["note"]
    init = json.loads(next(c for c in fake.calls if "video/init" in str(c.url)).content)
    assert init["post_info"]["privacy_level"] == "SELF_ONLY"
    assert init["source_info"] == {"source": "FILE_UPLOAD", "video_size": 1000, "chunk_size": 1000,
                                   "total_chunk_count": 1}
    put = next(c for c in fake.calls if c.method == "PUT")
    assert put.headers["Content-Range"] == "bytes 0-999/1000"


def test_tiktok_api_error_is_reported(api):
    api({("GET", "user/info"): {"error": {"code": "access_token_invalid", "message": "token expired"}}})
    with pytest.raises(base.PlatformError, match="token expired"):
        TikTok().fetch_stats(ACC)


def test_tiktok_refresh_when_close_to_expiry(api):
    api({("POST", "oauth/token"): {"access_token": "new", "refresh_token": "rt2", "expires_in": 86400,
                                   "open_id": "o"}})
    from datetime import datetime, timedelta, timezone
    soon = {**ACC, "expires_at": (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()}
    later = {**ACC, "expires_at": (datetime.now(timezone.utc) + timedelta(hours=20)).isoformat()}
    assert TikTok().refresh(later) is None
    fields = TikTok().refresh(soon)
    assert fields["access_token"] == "new" and "account_id" not in fields


def test_linkedin_text_post_and_reply(api):
    fake = api({
        ("POST", "/rest/posts"): (201, {}, {"x-restli-id": "urn:li:share:7"}),
        ("POST", "/rest/socialActions/"): (201, {}),
    })
    li = LinkedIn()
    acc = {**ACC, "account_id": "42"}
    res = li.publish(acc, "Hello LinkedIn", None, None, None)
    assert res["id"] == "urn:li:share:7"
    body = json.loads(next(c for c in fake.calls if c.url.path == "/rest/posts").content)
    assert body["author"] == "urn:li:organization:42" and body["commentary"] == "Hello LinkedIn"
    assert fake.calls[0].headers["LinkedIn-Version"]
    li.reply(acc, {"parent_id": "urn:li:share:7", "external_id": "urn:li:comment:(urn:li:share:7,9)"}, "Thanks!")
    reply = fake.calls[-1]
    assert "urn%3Ali%3Ashare%3A7" in str(reply.url)
    assert json.loads(reply.content)["parentComment"] == "urn:li:comment:(urn:li:share:7,9)"


def test_linkedin_rejects_video():
    with pytest.raises(base.PlatformError):
        LinkedIn().check_media("x", "video")


def test_linkedin_personal_profile_connect_and_post(api):
    fake = api({
        ("POST", "oauth/v2/accessToken"): {"access_token": "lt", "expires_in": 5184000},
        ("GET", "/v2/userinfo"): {"sub": "abc123", "name": "Faisal Duke"},
        ("POST", "/rest/posts"): (201, {}, {"x-restli-id": "urn:li:share:9"}),
    })
    li = LinkedInPersonal()
    assert "w_member_social" in li.auth_url("s") and "organization" not in li.auth_url("s")
    acc = li.exchange_code("CODE")
    assert acc["account_id"] == "abc123" and acc["username"] == "Faisal Duke"
    li.publish({**ACC, **acc}, "Hi from my profile", None, None, None)
    body = json.loads(fake.calls[-1].content)
    assert body["author"] == "urn:li:person:abc123"
    assert li.fetch_inbox(acc) == [] and not li.has_stats and not li.can_comments


def test_registry_has_four_accounts_per_brand():
    from app.platforms import all_platforms, get_platform
    keys = [p.key for p in all_platforms()]
    assert keys == ["deuk/instagram", "deuk/tiktok", "deuk/linkedin", "deuk/threads",
                    "faisal/instagram", "faisal/tiktok", "faisal/linkedin", "faisal/threads"]
    assert isinstance(get_platform("faisal", "linkedin"), LinkedInPersonal)
    assert not isinstance(get_platform("deuk", "linkedin"), LinkedInPersonal)
    assert get_platform("faisal", "instagram").display == "Faisal Duke · Instagram"
