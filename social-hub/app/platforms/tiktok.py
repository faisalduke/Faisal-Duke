"""TikTok, via TikTok for Developers (Login Kit, Display API, Content Posting API).

Docs: https://developers.tiktok.com/doc/overview
Note: until TikTok approves ("audits") your app, videos you post are only
visible to you (private). TikTok offers no API for reading comments or DMs.
"""
import math
import os
from datetime import timedelta
from urllib.parse import urlencode

from ..config import settings
from .base import Platform, PlatformError, expires_from, expires_within, http

API = "https://open.tiktokapis.com/v2"
SCOPES = ["user.info.basic", "user.info.profile", "user.info.stats", "video.list", "video.publish"]
CHUNK = 10 * 1024 * 1024


def tcheck(resp) -> dict:
    try:
        body = resp.json()
    except ValueError:
        raise PlatformError(f"TikTok HTTP {resp.status_code}: {resp.text[:200]}")
    err = body.get("error") or {}
    if resp.status_code >= 400 or (isinstance(err, dict) and err.get("code") not in (None, "ok")):
        msg = err.get("message") if isinstance(err, dict) else body.get("error_description", err)
        raise PlatformError(f"TikTok: {msg or body.get('error_description') or resp.status_code}")
    return body


class TikTok(Platform):
    name = "tiktok"
    label = "TikTok"
    color = "#00c2c7"
    can_video = True
    char_limit = 2200
    limits_note = ("Video posts only. Until TikTok approves your app, posts are private (only you see them). "
                   "TikTok's API does not give access to comments or messages.")

    def configured(self) -> bool:
        return bool(settings.tiktok_client_key and settings.tiktok_client_secret)

    def auth_url(self, state: str) -> str:
        return "https://www.tiktok.com/v2/auth/authorize/?" + urlencode({
            "client_key": settings.tiktok_client_key,
            "scope": ",".join(SCOPES),
            "response_type": "code",
            "redirect_uri": settings.redirect_uri(self.name),
            "state": state,
        })

    def _token(self, data: dict) -> dict:
        with http() as c:
            body = tcheck(c.post(f"{API}/oauth/token/", data={
                "client_key": settings.tiktok_client_key,
                "client_secret": settings.tiktok_client_secret, **data},
                headers={"Content-Type": "application/x-www-form-urlencoded"}))
        return {
            "account_id": body.get("open_id"),
            "access_token": body["access_token"],
            "refresh_token": body.get("refresh_token"),
            "expires_at": expires_from(body.get("expires_in")),
        }

    def exchange_code(self, code: str) -> dict:
        fields = self._token({"code": code, "grant_type": "authorization_code",
                              "redirect_uri": settings.redirect_uri(self.name)})
        fields["username"] = self._user(fields).get("display_name")
        return fields

    def refresh(self, acc: dict) -> dict | None:
        if not acc.get("refresh_token") or not expires_within(acc, timedelta(hours=3)):
            return None
        fields = self._token({"grant_type": "refresh_token", "refresh_token": acc["refresh_token"]})
        fields.pop("account_id", None)
        return fields

    def _auth(self, acc):
        return {"Authorization": f"Bearer {acc['access_token']}"}

    def _user(self, acc) -> dict:
        with http() as c:
            body = tcheck(c.get(f"{API}/user/info/", headers=self._auth(acc), params={
                "fields": "open_id,display_name,follower_count,likes_count,video_count"}))
        return (body.get("data") or {}).get("user", {})

    def fetch_stats(self, acc: dict) -> dict:
        user = self._user(acc)
        with http() as c:
            body = tcheck(c.post(f"{API}/video/list/", headers=self._auth(acc),
                                 params={"fields": "id,view_count,like_count,comment_count"},
                                 json={"max_count": 20}))
        videos = (body.get("data") or {}).get("videos", [])
        return {
            "followers": user.get("follower_count"),
            "posts_count": user.get("video_count"),
            "likes": user.get("likes_count"),
            "comments": sum(v.get("comment_count") or 0 for v in videos),
            "views": sum(v.get("view_count") or 0 for v in videos),
        }

    def publish(self, acc, text, media_path, media_type, media_url) -> dict:
        self.check_media(text, media_type)
        size = os.path.getsize(media_path)
        if size <= 64 * 1024 * 1024:
            chunk, count = size, 1
        else:
            chunk, count = CHUNK, math.floor(size / CHUNK)
        with http() as c:
            info = tcheck(c.post(f"{API}/post/publish/creator_info/query/", headers=self._auth(acc), json={}))
            options = (info.get("data") or {}).get("privacy_level_options") or ["SELF_ONLY"]
            privacy = "PUBLIC_TO_EVERYONE" if "PUBLIC_TO_EVERYONE" in options else options[0]
            init = tcheck(c.post(f"{API}/post/publish/video/init/", headers=self._auth(acc), json={
                "post_info": {"title": text, "privacy_level": privacy},
                "source_info": {"source": "FILE_UPLOAD", "video_size": size,
                                "chunk_size": chunk, "total_chunk_count": count},
            }))["data"]
            with open(media_path, "rb") as f:
                for i in range(count):
                    start = i * chunk
                    end = size - 1 if i == count - 1 else start + chunk - 1
                    f.seek(start)
                    data = f.read(end - start + 1)
                    resp = c.put(init["upload_url"], content=data, headers={
                        "Content-Type": "video/mp4",
                        "Content-Range": f"bytes {start}-{end}/{size}"})
                    if resp.status_code >= 400:
                        raise PlatformError(f"TikTok upload failed (HTTP {resp.status_code}).")
        note = "" if privacy == "PUBLIC_TO_EVERYONE" else " (private until TikTok approves the app)"
        return {"id": init["publish_id"], "url": None, "note": f"Uploaded to TikTok{note}."}
