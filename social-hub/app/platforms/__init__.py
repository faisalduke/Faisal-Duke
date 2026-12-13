from ..config import settings
from .base import Platform, PlatformError
from .demo import Demo
from .instagram import Instagram
from .linkedin import LinkedIn
from .threads import Threads
from .tiktok import TikTok

_REAL: list[Platform] = [Instagram(), TikTok(), LinkedIn(), Threads()]


def all_platforms() -> list[Platform]:
    return [Demo(p) for p in _REAL] if settings.demo_mode else list(_REAL)


def get_platform(name: str) -> Platform:
    for p in all_platforms():
        if p.name == name:
            return p
    raise KeyError(name)


__all__ = ["Platform", "PlatformError", "all_platforms", "get_platform"]
