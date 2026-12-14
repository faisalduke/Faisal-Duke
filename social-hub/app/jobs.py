"""LESSON 5: Background jobs.

While the app runs, these jobs repeat on their own:
  every minute     publish posts whose time has come
  every 15 minutes collect stats and new comments/messages (and raise alerts)
  every 6 hours    renew access tokens before they expire
Every job covers every brand (e.g. Deuk Gastronomy and Faisal Duke).
"""
import json
import logging
from datetime import datetime, timezone
from pathlib import Path

from apscheduler.schedulers.background import BackgroundScheduler

from . import alerts, db
from .config import settings
from .platforms import PlatformError, all_platforms, get_platform

log = logging.getLogger("socialhub.jobs")


def media_url(filename: str | None) -> str | None:
    return f"{settings.public_base_url}/media/{filename}" if filename else None


def split_key(key: str) -> tuple[str, str]:
    """"faisal/instagram" -> ("faisal", "instagram")."""
    brand, _, name = key.partition("/")
    return (brand, name) if name else (settings.default_brand, brand)


def publish_post(post_id: int) -> dict:
    with db.connect() as conn:
        row = conn.execute("SELECT * FROM posts WHERE id=?", (post_id,)).fetchone()
        if not row or row["status"] not in ("scheduled", "failed", "partial"):
            return {}
        conn.execute("UPDATE posts SET status='publishing' WHERE id=?", (post_id,))
    post = dict(row)
    results = json.loads(post["results"] or "{}")
    media_path = str(settings.media_dir / post["media_file"]) if post["media_file"] else None
    for key in json.loads(post["platforms"]):
        if results.get(key, {}).get("ok"):
            continue  # already published there on an earlier attempt
        brand, name = split_key(key)
        try:
            platform = get_platform(brand, name)
            acc = db.get_account(brand, name)
            if not acc:
                raise PlatformError(f"{platform.display} is not connected.")
            res = platform.publish(acc, post["text"], media_path, post["media_type"], media_url(post["media_file"]))
            results[key] = {"ok": True, **res}
        except Exception as exc:
            log.exception("Publishing post %s to %s failed", post_id, key)
            results[key] = {"ok": False, "error": str(exc)}
            alerts.raise_alert(f"Post #{post_id} failed on {settings.brand_label(brand)} · {name}: {exc}",
                               name, "error", brand=brand)
    oks = [r["ok"] for r in results.values()]
    status = "published" if all(oks) else ("partial" if any(oks) else "failed")
    with db.connect() as conn:
        conn.execute("UPDATE posts SET status=?, results=? WHERE id=?", (status, json.dumps(results), post_id))
    return results


def publish_due() -> None:
    with db.connect() as conn:
        ids = [r["id"] for r in conn.execute(
            "SELECT id FROM posts WHERE status='scheduled' AND scheduled_at<=? ORDER BY scheduled_at",
            (db.now_iso(),))]
    for pid in ids:
        publish_post(pid)


def sync_platform(platform) -> None:
    acc = db.get_account(platform.brand, platform.name)
    if not acc:
        return
    if platform.has_stats:
        stats = platform.fetch_stats(acc)
        with db.connect() as conn:
            prev = conn.execute("SELECT followers FROM stats WHERE brand=? AND platform=? "
                                "ORDER BY taken_at DESC LIMIT 1", (platform.brand, platform.name)).fetchone()
            conn.execute(
                "INSERT INTO stats (brand, platform, taken_at, followers, posts_count, likes, comments, views) "
                "VALUES (?,?,?,?,?,?,?,?)",
                (platform.brand, platform.name, db.now_iso(), stats.get("followers"), stats.get("posts_count"),
                 stats.get("likes"), stats.get("comments"), stats.get("views")))
        alerts.check_followers(platform, prev["followers"] if prev else None, stats.get("followers"))

    first_sync = not acc["extra"].get("inbox_synced")
    for item in platform.fetch_inbox(acc):
        with db.connect() as conn:
            cur = conn.execute(
                "INSERT OR IGNORE INTO inbox (brand, platform, kind, external_id, parent_id, author, text, "
                "created_at, permalink, seen) VALUES (?,?,?,?,?,?,?,?,?,?)",
                (platform.brand, platform.name, item["kind"], item["external_id"], item.get("parent_id"),
                 item.get("author"), item.get("text"), item.get("created_at"), item.get("permalink"),
                 1 if first_sync else 0))
        # Don't flood alerts with old comments the very first time an account syncs.
        if cur.rowcount and not first_sync:
            alerts.check_new_inbox_item(platform, item)
    if first_sync:
        db.save_account(platform.brand, platform.name, extra={**acc["extra"], "inbox_synced": True})


def sync_all() -> None:
    for platform in all_platforms():
        try:
            sync_platform(platform)
        except Exception as exc:
            log.exception("Sync failed for %s", platform.key)
            db.add_alert(f"Could not refresh {platform.display}: {exc}", platform.name, "error", platform.brand)


def refresh_tokens() -> None:
    for platform in all_platforms():
        acc = db.get_account(platform.brand, platform.name)
        if not acc:
            continue
        try:
            fields = platform.refresh(acc)
            if fields:
                db.save_account(platform.brand, platform.name, **fields)
        except Exception as exc:
            alerts.raise_alert(f"{platform.display} login needs renewing: {exc}. "
                               f"Open Accounts and press Reconnect.", platform.name, "error", brand=platform.brand)
        acc = db.get_account(platform.brand, platform.name)
        if acc and acc.get("expires_at") and datetime.fromisoformat(acc["expires_at"]) < datetime.now(timezone.utc):
            alerts.raise_alert(f"{platform.display} login has expired. Open Accounts and press Reconnect.",
                               platform.name, "error", brand=platform.brand)


def cleanup_media() -> None:
    """Delete uploaded files of posts published more than 7 days ago."""
    with db.connect() as conn:
        keep = {r["media_file"] for r in conn.execute(
            "SELECT media_file FROM posts WHERE media_file IS NOT NULL AND "
            "(status!='published' OR scheduled_at > datetime('now','-7 days'))")}
    for f in Path(settings.media_dir).glob("*"):
        if f.name not in keep and f.stat().st_mtime < datetime.now().timestamp() - 7 * 86400:
            f.unlink(missing_ok=True)


def start_scheduler() -> BackgroundScheduler:
    sched = BackgroundScheduler(timezone="UTC")
    sched.add_job(publish_due, "interval", minutes=1, id="publish", max_instances=1, coalesce=True)
    sched.add_job(sync_all, "interval", minutes=15, id="sync", max_instances=1, coalesce=True,
                  next_run_time=datetime.now(timezone.utc))
    sched.add_job(refresh_tokens, "interval", hours=6, id="tokens", max_instances=1, coalesce=True,
                  next_run_time=datetime.now(timezone.utc))
    sched.add_job(cleanup_media, "interval", hours=24, id="cleanup", max_instances=1)
    sched.start()
    return sched
