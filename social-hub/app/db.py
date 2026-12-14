"""LESSON 2: The database.

A single SQLite file (data/socialhub.db) keeps connected accounts, scheduled
posts, stats snapshots, the comments/messages inbox and alerts.
Every account, stat, inbox item and alert belongs to a brand (e.g. Deuk
Gastronomy or Faisal Duke).
"""
import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone

from .config import settings

SCHEMA = """
CREATE TABLE IF NOT EXISTS accounts (
    brand TEXT NOT NULL,
    platform TEXT NOT NULL,
    account_id TEXT,
    username TEXT,
    access_token TEXT,
    refresh_token TEXT,
    expires_at TEXT,
    extra TEXT DEFAULT '{}',
    connected_at TEXT,
    PRIMARY KEY (brand, platform)
);
CREATE TABLE IF NOT EXISTS posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    text TEXT NOT NULL DEFAULT '',
    media_file TEXT,
    media_type TEXT,
    platforms TEXT NOT NULL,          -- JSON list of "brand/platform"
    scheduled_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'scheduled',
    results TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS stats (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    brand TEXT NOT NULL,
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
    brand TEXT NOT NULL,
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
    UNIQUE(brand, platform, kind, external_id)
);
CREATE TABLE IF NOT EXISTS alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    brand TEXT,
    platform TEXT,
    level TEXT NOT NULL DEFAULT 'info',
    message TEXT NOT NULL,
    created_at TEXT NOT NULL,
    seen INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS oauth_states (
    state TEXT PRIMARY KEY,
    brand TEXT NOT NULL,
    platform TEXT NOT NULL,
    created_at TEXT NOT NULL
);
"""


def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def _columns(db, table: str) -> set[str]:
    return {r[1] for r in db.execute(f"PRAGMA table_info({table})")}


def _migrate(db) -> None:
    """Upgrade a database made before brands existed: old data belongs to the first brand."""
    tables = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    old = settings.default_brand
    for table in ("accounts", "stats", "inbox", "alerts", "oauth_states"):
        if table in tables and "brand" not in _columns(db, table):
            db.execute(f"ALTER TABLE {table} RENAME TO {table}_old")
            tables.discard(table)
    db.executescript(SCHEMA)
    copies = {
        "accounts": "account_id, username, access_token, refresh_token, expires_at, extra, connected_at, platform",
        "stats": "platform, taken_at, followers, posts_count, likes, comments, views",
        "inbox": "platform, kind, external_id, parent_id, author, text, created_at, permalink, replied, reply_text, seen",
        "alerts": "platform, level, message, created_at, seen",
    }
    for table, cols in copies.items():
        if f"{table}_old" in {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}:
            db.execute(f"INSERT INTO {table} (brand, {cols}) SELECT ?, {cols} FROM {table}_old", (old,))
            db.execute(f"DROP TABLE {table}_old")
    db.execute("DROP TABLE IF EXISTS oauth_states_old")
    # Old posts named just "instagram"; now it is "deuk/instagram".
    for row in db.execute("SELECT id, platforms, results FROM posts").fetchall():
        names = json.loads(row[1])
        if any("/" not in n for n in names):
            fix = lambda n: n if "/" in n else f"{old}/{n}"
            results = {fix(k): v for k, v in json.loads(row[2] or "{}").items()}
            db.execute("UPDATE posts SET platforms=?, results=? WHERE id=?",
                       (json.dumps([fix(n) for n in names]), json.dumps(results), row[0]))


def init_db() -> None:
    settings.data_dir.mkdir(parents=True, exist_ok=True)
    settings.media_dir.mkdir(parents=True, exist_ok=True)
    with connect() as db:
        _migrate(db)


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

def get_account(brand: str, platform: str) -> dict | None:
    with connect() as db:
        row = db.execute("SELECT * FROM accounts WHERE brand=? AND platform=?", (brand, platform)).fetchone()
    if not row:
        return None
    acc = dict(row)
    acc["extra"] = json.loads(acc.get("extra") or "{}")
    return acc


def save_account(brand: str, platform: str, **fields) -> None:
    current = get_account(brand, platform) or {}
    merged = {**current, **fields}
    extra = json.dumps(merged.get("extra") or {})
    with connect() as db:
        db.execute(
            """INSERT INTO accounts (brand, platform, account_id, username, access_token, refresh_token,
                                     expires_at, extra, connected_at)
               VALUES (?,?,?,?,?,?,?,?,?)
               ON CONFLICT(brand, platform) DO UPDATE SET account_id=excluded.account_id,
                 username=excluded.username, access_token=excluded.access_token,
                 refresh_token=excluded.refresh_token, expires_at=excluded.expires_at,
                 extra=excluded.extra""",
            (brand, platform, merged.get("account_id"), merged.get("username"), merged.get("access_token"),
             merged.get("refresh_token"), merged.get("expires_at"), extra,
             merged.get("connected_at") or now_iso()),
        )


def delete_account(brand: str, platform: str) -> None:
    with connect() as db:
        db.execute("DELETE FROM accounts WHERE brand=? AND platform=?", (brand, platform))


# ---- alerts -----------------------------------------------------------------

def add_alert(message: str, platform: str | None = None, level: str = "info", brand: str | None = None) -> int:
    with connect() as db:
        cur = db.execute(
            "INSERT INTO alerts (brand, platform, level, message, created_at) VALUES (?,?,?,?,?)",
            (brand, platform, level, message, now_iso()),
        )
        return cur.lastrowid
