"""Demo mode: fake data so you can try the dashboard before connecting real accounts.
Turn it on with DEMO_MODE=true. Nothing is sent to any social network."""
import random
import uuid
from datetime import datetime, timedelta, timezone

from .base import Platform

SAMPLE_COMMENTS = [
    ("chef_amira", "Is the tasting menu available for private events?"),
    ("foodie.kl", "This plating is stunning 😍"),
    ("hotelgm_rina", "Could you share your consulting rates? Sent you a DM."),
    ("daniel.eats", "When is your next workshop?"),
    ("halal_hub", "Do you help with halal certification for new kitchens?"),
]


class Demo(Platform):
    def __init__(self, real: Platform):
        self.real = real
        for attr in ("name", "label", "color", "can_text", "can_image", "can_video",
                     "can_comments", "can_messages", "limits_note", "char_limit", "has_stats",
                     "brand", "brand_label"):
            setattr(self, attr, getattr(real, attr))

    def configured(self) -> bool:
        return True

    def exchange_code(self, code: str) -> dict:
        handle = {"deuk": "deuk.gastronomy", "faisal": "faisalduke"}.get(self.brand, self.brand)
        return {"account_id": f"demo-{self.brand}-{self.name}", "username": f"{handle} ({self.label} demo)",
                "access_token": "demo", "refresh_token": None,
                "expires_at": (datetime.now(timezone.utc) + timedelta(days=60)).isoformat()}

    def fetch_stats(self, acc: dict) -> dict:
        if not self.has_stats:
            return {}
        base = {"instagram": 4200, "threads": 900, "tiktok": 2600, "linkedin": 1500}.get(self.name, 1000)
        if self.brand != "deuk":
            base = base * 2 // 3
        day = datetime.now(timezone.utc).timetuple().tm_yday
        hour = datetime.now(timezone.utc).hour
        followers = base + day * 3 + hour + random.randint(-2, 4)
        return {"followers": followers, "posts_count": 120 + day % 10,
                "likes": followers // 3 + random.randint(0, 40),
                "comments": followers // 40 + random.randint(0, 5),
                "views": followers * 4 + random.randint(0, 400)}

    def fetch_inbox(self, acc: dict) -> list[dict]:
        if not self.can_comments:
            return []
        items = []
        for i, (user, text) in enumerate(SAMPLE_COMMENTS[: random.randint(2, 5)]):
            items.append({"kind": "comment", "external_id": f"{self.brand}-{self.name}-c{i}", "parent_id": "post1",
                          "author": user, "text": text,
                          "created_at": (datetime.now(timezone.utc) - timedelta(hours=i * 3)).isoformat(),
                          "permalink": None})
        if self.can_messages:
            items.append({"kind": "message", "external_id": f"{self.brand}-{self.name}-m1", "parent_id": "u1",
                          "author": "events.marriott", "text": "Hi, we'd like a menu revamp proposal.",
                          "created_at": datetime.now(timezone.utc).isoformat(), "permalink": None})
        return items

    def publish(self, acc, text, media_path, media_type, media_url) -> dict:
        self.check_media(text, media_type)
        return {"id": f"demo-{uuid.uuid4().hex[:8]}", "url": None, "note": "Demo mode: nothing was really posted."}

    def reply(self, acc, item, text) -> None:
        if item["kind"] == "message" and not self.can_messages:
            super().reply(acc, item, text)
