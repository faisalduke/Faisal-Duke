"""Builds one connector per (brand, platform): e.g. Deuk Gastronomy's Instagram and
Faisal Duke's Instagram are two separate accounts with their own logins."""
from ..config import settings
from .base import Platform, PlatformError
from .demo import Demo
from .instagram import Instagram
from .linkedin import LinkedIn, LinkedInPersonal
from .threads import Threads
from .tiktok import TikTok


def _build() -> list[Platform]:
    out = []
    for brand, label in settings.brands:
        linkedin = LinkedInPersonal() if brand in settings.linkedin_personal_brands else LinkedIn()
        for p in (Instagram(), TikTok(), linkedin, Threads()):
            p.brand, p.brand_label = brand, label
            out.append(Demo(p) if settings.demo_mode else p)
    return out


_ALL = _build()


def all_platforms(brand: str | None = None) -> list[Platform]:
    return [p for p in _ALL if brand in (None, "", "all", p.brand)]


def get_platform(brand: str, name: str) -> Platform:
    for p in _ALL:
        if p.brand == brand and p.name == name:
            return p
    raise KeyError(f"{brand}/{name}")


__all__ = ["Platform", "PlatformError", "all_platforms", "get_platform"]
