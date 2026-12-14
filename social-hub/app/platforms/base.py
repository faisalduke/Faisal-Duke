"""LESSON 3: Platforms.

Each social network gets one small class with the same methods, so the rest of
the app can treat them all alike:

    auth_url / exchange_code / refresh   -> connect your account (OAuth)
    fetch_stats                          -> followers, likes, views ...
    fetch_inbox                          -> new comments and messages
    publish                              -> post text / photo / video
    reply                                -> answer a comment or message
"""
from __future__ import annotations

import time
from datetime import datetime, timedelta, timezone

import httpx

# Tests replace this with httpx.MockTransport so no real network is used.
TRANSPORT: httpx.BaseTransport | None = None


class PlatformError(Exception):
    pass


def http() -> httpx.Client:
    return httpx.Client(timeout=60, transport=TRANSPORT, follow_redirects=True)


def check(resp: httpx.Response) -> dict:
    """Return the JSON body, or raise PlatformError with the platform's own message."""
    try:
        body = resp.json() if resp.content else {}
    except ValueError:
        body = {"raw": resp.text[:300]}
    if resp.status_code >= 400:
        err = body.get("error") if isinstance(body, dict) else None
        if isinstance(err, dict):
            msg = err.get("message") or err.get("error_user_msg") or str(err)
        else:
            msg = (body.get("message") or body.get("error_description") or err or body) if isinstance(body, dict) else body
        raise PlatformError(f"HTTP {resp.status_code}: {msg}")
    return body if isinstance(body, dict) else {"data": body}


def expires_from(seconds) -> str | None:
    if not seconds:
        return None
    return (datetime.now(timezone.utc) + timedelta(seconds=int(seconds))).replace(microsecond=0).isoformat()


def expires_within(acc: dict, delta: timedelta) -> bool:
    if not acc.get("expires_at"):
        return False
    return datetime.fromisoformat(acc["expires_at"]) - datetime.now(timezone.utc) < delta


def wait_until(check_fn, timeout: float = 300, every: float = 5) -> None:
    """Poll check_fn() until it returns True (ready) or raises; give up after timeout."""
    deadline = time.monotonic() + timeout
    while True:
        if check_fn():
            return
        if time.monotonic() > deadline:
            raise PlatformError("Timed out waiting for the platform to process the media.")
        time.sleep(every)


class Platform:
    name = ""
    label = ""
    color = "#666"
    # Which features the official API allows for this platform.
    can_text = False
    can_image = False
    can_video = False
    can_comments = False
    can_messages = False
    limits_note = ""
    char_limit = 2200
    has_stats = True
    # Set per brand by the registry (platforms/__init__.py).
    brand = ""
    brand_label = ""

    @property
    def key(self) -> str:
        """Unique id of this account slot, e.g. "faisal/instagram"."""
        return f"{self.brand}/{self.name}"

    @property
    def display(self) -> str:
        return f"{self.brand_label} · {self.label}"

    @property
    def brand_short(self) -> str:
        return self.brand_label.split()[0] if self.brand_label else ""

    def configured(self) -> bool:
        raise NotImplementedError

    def auth_url(self, state: str) -> str:
        raise NotImplementedError

    def exchange_code(self, code: str) -> dict:
        """Return fields for db.save_account()."""
        raise NotImplementedError

    def refresh(self, acc: dict) -> dict | None:
        """Return updated token fields if a refresh was needed and done, else None."""
        return None

    def fetch_stats(self, acc: dict) -> dict:
        raise NotImplementedError

    def fetch_inbox(self, acc: dict) -> list[dict]:
        return []

    def publish(self, acc: dict, text: str, media_path: str | None, media_type: str | None,
                media_url: str | None) -> dict:
        """Return {"id": ..., "url": ...}."""
        raise NotImplementedError

    def reply(self, acc: dict, item: dict, text: str) -> None:
        raise PlatformError(f"Replying is not available on {self.label}.")

    def check_media(self, text: str, media_type: str | None) -> None:
        if media_type is None and not self.can_text:
            need = "a photo or video" if self.can_image else "a video"
            raise PlatformError(f"{self.label} needs {need}.")
        if media_type == "image" and not self.can_image:
            raise PlatformError(f"{self.label} does not accept photo posts through its API.")
        if media_type == "video" and not self.can_video:
            raise PlatformError(f"{self.label} does not accept video posts here.")
        if len(text) > self.char_limit:
            raise PlatformError(f"{self.label} allows at most {self.char_limit} characters.")
