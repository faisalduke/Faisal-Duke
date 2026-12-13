"""LESSON 2: The database.

A single SQLite file (data/socialhub.db) keeps connected accounts, scheduled
posts, stats snapshots, the comments/messages inbox and alerts.
"""
import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone

from .config import settings

SCHEMA = """
CREATE TABLE IF NOT EXISTS accounts (
    platform TEXT PRIMARY KEY,
    account_id TEXT,
    username TEXT,
    access_token TEXT,
    refresh_token TEXT,
    expires_at TEXT,
    extra TEXT DEFAULT '{}',
    connected_at TEXT
);
CREATE TABLE IF NOT EXISTS posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    text TEXT NOT NULL DEFAULT '',
    media_file TEXT,
    media_type TEXT,
    platforms TEXT NOT NULL,
    scheduled_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'scheduled',
    results TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS stats (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    platform TEXT NOT NULL,
    taken_at TEXT NOT NULL,
    followers INTEGER,
    posts_count INTEGER,
    likes INTEGER,
    comments INTEGER,
    views INTEGER
);
CREATE TABLE IF NOT EXISTS inbox (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    platform TEXT NOT NULL,
    kind TEXT NOT NULL,
    external_id TEXT NOT NULL,
    parent_id TEXT,
    author TEXT,
    text TEXT,
    created_at TEXT,
    permalink TEXT,
    replied INTEGER NOT NULL DEFAULT 0,
    reply_text TEXT,
    seen INTEGER NOT NULL DEFAULT 0,
    UNIQUE(platform, kind, external_id)
);
CREATE TABLE IF NOT EXISTS alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    platform TEXT,
    level TEXT NOT NULL DEFAULT 'info',
    message TEXT NOT NULL,
    created_at TEXT NOT NULL,
    seen INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS oauth_states (
    state TEXT PRIMARY KEY,
    platform TEXT NOT NULL,
    created_at TEXT NOT NULL
);
"""


def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def init_db() -> None:
    settings.data_dir.mkdir(parents=True, exist_ok=True)
    settings.media_dir.mkdir(parents=True, exist_ok=True)
    with connect() as db:
        db.executescript(SCHEMA)


@contextmanager
def connect():
    conn = sqlite3.connect(settings.db_path, timeout=30)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


# ---- accounts ---------------------------------------------------------------

def get_account(platform: str) -> dict | None:
    with connect() as db:
        row = db.execute("SELECT * FROM accounts WHERE platform=?", (platform,)).fetchone()
    if not row:
        return None
    acc = dict(row)
    acc["extra"] = json.loads(acc.get("extra") or "{}")
    return acc


def save_account(platform: str, **fields) -> None:
    current = get_account(platform) or {}
    merged = {**current, **fields}
    extra = json.dumps(merged.get("extra") or {})
    with connect() as db:
        db.execute(
            """INSERT INTO accounts (platform, account_id, username, access_token, refresh_token,
                                     expires_at, extra, connected_at)
               VALUES (?,?,?,?,?,?,?,?)
               ON CONFLICT(platform) DO UPDATE SET account_id=excluded.account_id,
                 username=excluded.username, access_token=excluded.access_token,
                 refresh_token=excluded.refresh_token, expires_at=excluded.expires_at,
                 extra=excluded.extra""",
            (platform, merged.get("account_id"), merged.get("username"), merged.get("access_token"),
             merged.get("refresh_token"), merged.get("expires_at"), extra,
             merged.get("connected_at") or now_iso()),
        )


def delete_account(platform: str) -> None:
    with connect() as db:
        db.execute("DELETE FROM accounts WHERE platform=?", (platform,))


# ---- alerts -----------------------------------------------------------------

def add_alert(message: str, platform: str | None = None, level: str = "info") -> int:
    with connect() as db:
        cur = db.execute(
            "INSERT INTO alerts (platform, level, message, created_at) VALUES (?,?,?,?)",
            (platform, level, message, now_iso()),
        )
        return cur.lastrowid
