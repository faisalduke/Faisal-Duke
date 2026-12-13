"""Instagram, via Meta's official "Instagram API with Instagram Login".

Needs an Instagram Business or Creator account and a Meta developer app.
Docs: https://developers.facebook.com/docs/instagram-platform
"""
from datetime import timedelta
from urllib.parse import urlencode

from ..config import env, settings
from .base import Platform, PlatformError, check, expires_from, expires_within, http, wait_until

GRAPH = "https://graph.instagram.com"
SCOPES = [
    "instagram_business_basic",
    "instagram_business_content_publish",
    "instagram_business_manage_comments",
    "instagram_business_manage_messages",
    "instagram_business_manage_insights",
]


class Instagram(Platform):
    name = "instagram"
    label = "Instagram"
    color = "#d62976"
    can_image = True
    can_video = True
    can_comments = True
    can_messages = True
    char_limit = 2200
    limits_note = "Every post needs a photo or video (videos are posted as Reels)."

    @property
    def v(self) -> str:
        return f"{GRAPH}/{env('GRAPH_API_VERSION', 'v24.0')}"

    def configured(self) -> bool:
        return bool(settings.instagram_app_id and settings.instagram_app_secret)

    def auth_url(self, state: str) -> str:
        return "https://www.instagram.com/oauth/authorize?" + urlencode({
            "client_id": settings.instagram_app_id,
            "redirect_uri": settings.redirect_uri(self.name),
            "response_type": "code",
            "scope": ",".join(SCOPES),
            "state": state,
        })

    def exchange_code(self, code: str) -> dict:
        with http() as c:
            short = check(c.post("https://api.instagram.com/oauth/access_token", data={
                "client_id": settings.instagram_app_id,
                "client_secret": settings.instagram_app_secret,
                "grant_type": "authorization_code",
                "redirect_uri": settings.redirect_uri(self.name),
                "code": code,
            }))
            long = check(c.get(f"{GRAPH}/access_token", params={
                "grant_type": "ig_exchange_token",
                "client_secret": settings.instagram_app_secret,
                "access_token": short["access_token"],
            }))
            me = check(c.get(f"{self.v}/me", params={
                "fields": "user_id,username", "access_token": long["access_token"]}))
        return {
            "account_id": str(me.get("user_id") or short.get("user_id")),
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
                "grant_type": "ig_refresh_token", "access_token": acc["access_token"]}))
        return {"access_token": body["access_token"], "expires_at": expires_from(body.get("expires_in"))}

    def _recent_media(self, c, acc, limit=25) -> list[dict]:
        body = check(c.get(f"{self.v}/me/media", params={
            "fields": "id,caption,permalink,timestamp,like_count,comments_count",
            "limit": limit, "access_token": acc["access_token"]}))
        return body.get("data", [])

    def fetch_stats(self, acc: dict) -> dict:
        with http() as c:
            me = check(c.get(f"{self.v}/me", params={
                "fields": "username,followers_count,media_count", "access_token": acc["access_token"]}))
            media = self._recent_media(c, acc)
        return {
            "followers": me.get("followers_count"),
            "posts_count": me.get("media_count"),
            "likes": sum(m.get("like_count") or 0 for m in media),
            "comments": sum(m.get("comments_count") or 0 for m in media),
            "views": None,
        }

    def fetch_inbox(self, acc: dict) -> list[dict]:
        items = []
        token = acc["access_token"]
        me_name = (acc.get("username") or "").lower()
        with http() as c:
            for m in self._recent_media(c, acc, limit=10):
                if not m.get("comments_count"):
                    continue
                body = check(c.get(f"{self.v}/{m['id']}/comments", params={
                    "fields": "id,text,username,timestamp", "limit": 50, "access_token": token}))
                for cm in body.get("data", []):
                    if (cm.get("username") or "").lower() == me_name:
                        continue
                    items.append({
                        "kind": "comment", "external_id": cm["id"], "parent_id": m["id"],
                        "author": cm.get("username"), "text": cm.get("text"),
                        "created_at": cm.get("timestamp"), "permalink": m.get("permalink"),
                    })
            # Direct messages need the instagram_business_manage_messages permission;
            # if it is missing, comments still work.
            try:
                body = check(c.get(f"{self.v}/me/conversations", params={
                    "platform": "instagram",
                    "fields": "participants,messages.limit(5){id,message,from,created_time}",
                    "access_token": token}))
            except PlatformError:
                body = {}
            for conv in body.get("data", []):
                for msg in (conv.get("messages") or {}).get("data", []):
                    sender = msg.get("from") or {}
                    if str(sender.get("id")) == str(acc.get("account_id")) or \
                            (sender.get("username") or "").lower() == me_name:
                        continue
                    items.append({
                        "kind": "message", "external_id": msg["id"], "parent_id": sender.get("id"),
                        "author": sender.get("username"), "text": msg.get("message"),
                        "created_at": msg.get("created_time"), "permalink": None,
                    })
        return items

    def publish(self, acc, text, media_path, media_type, media_url) -> dict:
        self.check_media(text, media_type)
        token = acc["access_token"]
        uid = acc["account_id"]
        with http() as c:
            params = {"caption": text, "access_token": token}
            if media_type == "image":
                params["image_url"] = media_url
            else:
                params["media_type"] = "REELS"
                params["video_url"] = media_url
            container = check(c.post(f"{self.v}/{uid}/media", data=params))["id"]

            def ready():
                status = check(c.get(f"{self.v}/{container}", params={
                    "fields": "status_code", "access_token": token})).get("status_code")
                if status == "ERROR":
                    raise PlatformError("Instagram could not process this media file.")
                return status in (None, "FINISHED", "PUBLISHED")

            wait_until(ready, timeout=600)
            media_id = check(c.post(f"{self.v}/{uid}/media_publish", data={
                "creation_id": container, "access_token": token}))["id"]
            info = check(c.get(f"{self.v}/{media_id}", params={"fields": "permalink", "access_token": token}))
        return {"id": media_id, "url": info.get("permalink")}

    def reply(self, acc, item, text) -> None:
        with http() as c:
            if item["kind"] == "comment":
                check(c.post(f"{self.v}/{item['external_id']}/replies", data={
                    "message": text, "access_token": acc["access_token"]}))
            else:
                check(c.post(f"{self.v}/{acc['account_id']}/messages", params={
                    "access_token": acc["access_token"]}, json={
                    "recipient": {"id": item["parent_id"]}, "message": {"text": text}}))
