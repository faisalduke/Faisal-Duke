"""Threads, via Meta's official Threads API.

Docs: https://developers.facebook.com/docs/threads
"""
from datetime import timedelta
from urllib.parse import urlencode

from ..config import settings
from .base import Platform, PlatformError, check, expires_from, expires_within, http, wait_until

GRAPH = "https://graph.threads.net"
V = f"{GRAPH}/v1.0"
SCOPES = ["threads_basic", "threads_content_publish", "threads_manage_insights",
          "threads_manage_replies", "threads_read_replies"]


def _metric_total(entry: dict) -> int:
    if "total_value" in entry:
        return int((entry["total_value"] or {}).get("value") or 0)
    return sum(int(v.get("value") or 0) for v in entry.get("values", []))


class Threads(Platform):
    name = "threads"
    label = "Threads"
    color = "#bdbdbd"
    can_text = True
    can_image = True
    can_video = True
    can_comments = True
    char_limit = 500
    limits_note = "Up to 500 characters. Threads has no direct messages API, so only replies show in the inbox."

    def configured(self) -> bool:
        return bool(settings.threads_app_id and settings.threads_app_secret)

    def auth_url(self, state: str) -> str:
        return "https://threads.net/oauth/authorize?" + urlencode({
            "client_id": settings.threads_app_id,
            "redirect_uri": settings.redirect_uri(self.name),
            "scope": ",".join(SCOPES),
            "response_type": "code",
            "state": state,
        })

    def exchange_code(self, code: str) -> dict:
        with http() as c:
            short = check(c.post(f"{GRAPH}/oauth/access_token", data={
                "client_id": settings.threads_app_id,
                "client_secret": settings.threads_app_secret,
                "grant_type": "authorization_code",
                "redirect_uri": settings.redirect_uri(self.name),
                "code": code,
            }))
            long = check(c.get(f"{GRAPH}/access_token", params={
                "grant_type": "th_exchange_token",
                "client_secret": settings.threads_app_secret,
                "access_token": short["access_token"],
            }))
            me = check(c.get(f"{V}/me", params={"fields": "id,username", "access_token": long["access_token"]}))
        return {
            "account_id": str(me["id"]),
            "username": me.get("username"),
            "access_token": long["access_token"],
            "refresh_token": None,
            "expires_at": expires_from(long.get("expires_in")),
        }

    def refresh(self, acc: dict) -> dict | None:
        if not expires_within(acc, timedelta(days=10)):
            return None
        with http() as c:
            body = check(c.get(f"{GRAPH}/refresh_access_token", params={
                "grant_type": "th_refresh_token", "access_token": acc["access_token"]}))
        return {"access_token": body["access_token"], "expires_at": expires_from(body.get("expires_in"))}

    def fetch_stats(self, acc: dict) -> dict:
        with http() as c:
            body = check(c.get(f"{V}/{acc['account_id']}/threads_insights", params={
                "metric": "followers_count,likes,replies,views", "access_token": acc["access_token"]}))
        m = {e["name"]: _metric_total(e) for e in body.get("data", [])}
        return {"followers": m.get("followers_count"), "posts_count": None, "likes": m.get("likes"),
                "comments": m.get("replies"), "views": m.get("views")}

    def fetch_inbox(self, acc: dict) -> list[dict]:
        items = []
        token = acc["access_token"]
        me_name = (acc.get("username") or "").lower()
        with http() as c:
            posts = check(c.get(f"{V}/me/threads", params={
                "fields": "id,permalink,timestamp", "limit": 10, "access_token": token})).get("data", [])
            for p in posts:
                replies = check(c.get(f"{V}/{p['id']}/replies", params={
                    "fields": "id,text,username,timestamp,permalink", "access_token": token})).get("data", [])
                for r in replies:
                    if (r.get("username") or "").lower() == me_name:
                        continue
                    items.append({
                        "kind": "comment", "external_id": r["id"], "parent_id": p["id"],
                        "author": r.get("username"), "text": r.get("text"),
                        "created_at": r.get("timestamp"), "permalink": r.get("permalink") or p.get("permalink"),
                    })
        return items

    def _create_and_publish(self, c, acc, params: dict, is_video: bool) -> str:
        token = acc["access_token"]
        uid = acc["account_id"]
        container = check(c.post(f"{V}/{uid}/threads", data={**params, "access_token": token}))["id"]
        if is_video:
            def ready():
                status = check(c.get(f"{V}/{container}", params={
                    "fields": "status,error_message", "access_token": token}))
                if status.get("status") == "ERROR":
                    raise PlatformError(f"Threads could not process the video: {status.get('error_message')}")
                return status.get("status") in ("FINISHED", "PUBLISHED")
            wait_until(ready, timeout=600)
        return check(c.post(f"{V}/{uid}/threads_publish", data={
            "creation_id": container, "access_token": token}))["id"]

    def publish(self, acc, text, media_path, media_type, media_url) -> dict:
        self.check_media(text, media_type)
        params = {"text": text}
        if media_type == "image":
            params.update(media_type="IMAGE", image_url=media_url)
        elif media_type == "video":
            params.update(media_type="VIDEO", video_url=media_url)
        else:
            params["media_type"] = "TEXT"
        with http() as c:
            post_id = self._create_and_publish(c, acc, params, media_type == "video")
            info = check(c.get(f"{V}/{post_id}", params={"fields": "permalink", "access_token": acc["access_token"]}))
        return {"id": post_id, "url": info.get("permalink")}

    def reply(self, acc, item, text) -> None:
        with http() as c:
            self._create_and_publish(c, acc, {
                "media_type": "TEXT", "text": text, "reply_to_id": item["external_id"]}, False)
