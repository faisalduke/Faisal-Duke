"""LESSON 6: The web app.

Each @app.get / @app.post below is one page or button of the dashboard.
Run it locally with:  uvicorn app.main:app --reload
"""
import hmac
import json
import logging
import secrets
import shutil
import time
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from starlette.middleware.sessions import SessionMiddleware

from . import db, jobs
from .config import BASE_DIR, settings
from .platforms import PlatformError, all_platforms, get_platform

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("socialhub")

MAX_UPLOAD = 500 * 1024 * 1024
ALLOWED = {".jpg": "image", ".jpeg": "image", ".mp4": "video"}
TZ = ZoneInfo(settings.timezone)


@asynccontextmanager
async def lifespan(app: FastAPI):
    for problem in settings.problems():
        log.warning("CONFIG: %s", problem)
    db.init_db()
    sched = jobs.start_scheduler()
    yield
    sched.shutdown(wait=False)


app = FastAPI(title="Social Hub", lifespan=lifespan, docs_url=None, redoc_url=None)
app.add_middleware(SessionMiddleware, secret_key=settings.secret_key or secrets.token_hex(32),
                   same_site="lax", https_only=settings.public_base_url.startswith("https"),
                   max_age=14 * 86400)
app.mount("/static", StaticFiles(directory=BASE_DIR / "app" / "static"), name="static")
templates = Jinja2Templates(directory=BASE_DIR / "app" / "templates")


def local_time(value: str | None, fmt: str = "%d %b %Y, %H:%M") -> str:
    if not value:
        return ""
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return value
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(TZ).strftime(fmt)


templates.env.filters["local"] = local_time
templates.env.filters["fromjson"] = json.loads


# ---- login ------------------------------------------------------------------

class LoginRequired(Exception):
    pass


@app.exception_handler(LoginRequired)
async def _login_redirect(request: Request, exc: LoginRequired):
    return RedirectResponse("/login", status_code=303)


def require_login(request: Request) -> None:
    if not request.session.get("ok"):
        raise LoginRequired()


_failed: dict[str, list[float]] = {}


@app.get("/login", response_class=HTMLResponse)
def login_page(request: Request):
    return templates.TemplateResponse(request, "login.html", {"problems": settings.problems()})


@app.post("/login")
def login(request: Request, password: str = Form(...)):
    ip = request.client.host if request.client else "?"
    recent = [t for t in _failed.get(ip, []) if t > time.time() - 900]
    if len(recent) >= 5:
        return templates.TemplateResponse(request, "login.html", {
            "error": "Too many attempts. Try again in 15 minutes.", "problems": []}, status_code=429)
    if settings.admin_password and hmac.compare_digest(password.encode(), settings.admin_password.encode()):
        request.session.clear()
        request.session["ok"] = True
        _failed.pop(ip, None)
        return RedirectResponse("/", status_code=303)
    _failed[ip] = recent + [time.time()]
    return templates.TemplateResponse(request, "login.html", {
        "error": "Wrong password.", "problems": settings.problems()}, status_code=401)


@app.post("/logout")
def logout(request: Request):
    request.session.clear()
    return RedirectResponse("/login", status_code=303)


def page(request: Request, name: str, **ctx):
    with db.connect() as conn:
        unseen_inbox = conn.execute("SELECT COUNT(*) FROM inbox WHERE seen=0").fetchone()[0]
        unseen_alerts = conn.execute("SELECT COUNT(*) FROM alerts WHERE seen=0").fetchone()[0]
    flash = request.session.pop("flash", None)
    return templates.TemplateResponse(request, name, {
        "demo": settings.demo_mode, "unseen_inbox": unseen_inbox, "unseen_alerts": unseen_alerts,
        "flash": flash, "platforms": all_platforms(), "tzname": settings.timezone, **ctx})


def flash(request: Request, message: str, kind: str = "ok") -> None:
    request.session["flash"] = {"message": message, "kind": kind}


# ---- dashboard --------------------------------------------------------------

@app.get("/", response_class=HTMLResponse, dependencies=[Depends(require_login)])
def dashboard(request: Request):
    cards = []
    with db.connect() as conn:
        for p in all_platforms():
            rows = conn.execute("SELECT * FROM stats WHERE platform=? ORDER BY taken_at DESC LIMIT 2",
                                (p.name,)).fetchall()
            week = conn.execute("SELECT followers FROM stats WHERE platform=? AND taken_at<=? "
                                "ORDER BY taken_at DESC LIMIT 1",
                                (p.name, (datetime.now(timezone.utc) - timedelta(days=7)).isoformat())).fetchone()
            latest = dict(rows[0]) if rows else None
            change = None
            if latest and latest["followers"] is not None:
                ref = week or (rows[-1] if len(rows) > 1 else None)
                if ref and ref["followers"] is not None:
                    change = latest["followers"] - ref["followers"]
            cards.append({"p": p, "acc": db.get_account(p.name), "latest": latest, "change": change})
        upcoming = conn.execute("SELECT * FROM posts WHERE status='scheduled' ORDER BY scheduled_at LIMIT 5").fetchall()
        alerts_ = conn.execute("SELECT * FROM alerts ORDER BY id DESC LIMIT 5").fetchall()
        inbox = conn.execute("SELECT * FROM inbox WHERE replied=0 ORDER BY created_at DESC LIMIT 5").fetchall()
    return page(request, "dashboard.html", cards=cards, upcoming=upcoming, alerts=alerts_, inbox=inbox)


@app.get("/api/stats", dependencies=[Depends(require_login)])
def stats_api(days: int = 30):
    since = (datetime.now(timezone.utc) - timedelta(days=min(days, 365))).isoformat()
    out = {}
    with db.connect() as conn:
        for p in all_platforms():
            rows = conn.execute("SELECT taken_at, followers, likes, comments, views FROM stats "
                                "WHERE platform=? AND taken_at>=? ORDER BY taken_at", (p.name, since)).fetchall()
            # keep the last snapshot of each day
            per_day = {}
            for r in rows:
                per_day[local_time(r["taken_at"], "%Y-%m-%d")] = dict(r)
            out[p.name] = {"label": p.label, "color": p.color,
                           "points": [{"day": d, **{k: v for k, v in r.items() if k != "taken_at"}}
                                      for d, r in per_day.items()]}
    return JSONResponse(out)


# ---- compose & schedule -----------------------------------------------------

@app.get("/compose", response_class=HTMLResponse, dependencies=[Depends(require_login)])
def compose_page(request: Request):
    connected = {p.name for p in all_platforms() if db.get_account(p.name)}
    default_time = (datetime.now(TZ) + timedelta(hours=1)).strftime("%Y-%m-%dT%H:00")
    return page(request, "compose.html", connected=connected, default_time=default_time)


@app.post("/compose", dependencies=[Depends(require_login)])
async def compose(request: Request, text: str = Form(""), platforms: list[str] = Form([]),
                  when: str = Form("now"), scheduled_at: str = Form(""),
                  media: UploadFile | None = File(None)):
    text = text.strip()
    valid = {p.name: p for p in all_platforms()}
    chosen = [n for n in platforms if n in valid]
    if not chosen:
        flash(request, "Pick at least one platform.", "error")
        return RedirectResponse("/compose", status_code=303)

    media_file = media_type = None
    if media is not None and media.filename:
        ext = "." + media.filename.rsplit(".", 1)[-1].lower() if "." in media.filename else ""
        if ext not in ALLOWED:
            flash(request, "Photos must be .jpg and videos must be .mp4.", "error")
            return RedirectResponse("/compose", status_code=303)
        media_type = ALLOWED[ext]
        media_file = f"{uuid.uuid4().hex}{ext}"
        dest = settings.media_dir / media_file
        with dest.open("wb") as out:
            shutil.copyfileobj(media.file, out, length=1024 * 1024)
        if dest.stat().st_size > MAX_UPLOAD:
            dest.unlink()
            flash(request, "That file is too large (500 MB maximum).", "error")
            return RedirectResponse("/compose", status_code=303)

    problems = []
    for name in chosen:
        try:
            valid[name].check_media(text, media_type)
        except PlatformError as exc:
            problems.append(str(exc))
    if not text and not media_type:
        problems.append("Write something or attach a photo/video.")
    if problems:
        if media_file:
            (settings.media_dir / media_file).unlink(missing_ok=True)
        flash(request, " ".join(problems), "error")
        return RedirectResponse("/compose", status_code=303)

    if when == "later" and scheduled_at:
        try:
            local = datetime.fromisoformat(scheduled_at).replace(tzinfo=TZ)
        except ValueError:
            flash(request, "Could not read the date and time.", "error")
            return RedirectResponse("/compose", status_code=303)
        due = local.astimezone(timezone.utc).replace(microsecond=0).isoformat()
    else:
        due = db.now_iso()

    with db.connect() as conn:
        cur = conn.execute(
            "INSERT INTO posts (text, media_file, media_type, platforms, scheduled_at, created_at) "
            "VALUES (?,?,?,?,?,?)", (text, media_file, media_type, json.dumps(chosen), due, db.now_iso()))
        post_id = cur.lastrowid
    if when == "later" and scheduled_at:
        flash(request, f"Scheduled for {local_time(due)}.")
    else:
        results = jobs.publish_post(post_id)
        bad = {k: v["error"] for k, v in results.items() if not v.get("ok")}
        if bad:
            flash(request, "Some posts failed: " + "; ".join(f"{k}: {v}" for k, v in bad.items()), "error")
        else:
            flash(request, "Published!")
    return RedirectResponse("/posts", status_code=303)


@app.get("/posts", response_class=HTMLResponse, dependencies=[Depends(require_login)])
def posts_page(request: Request):
    with db.connect() as conn:
        rows = conn.execute("SELECT * FROM posts ORDER BY scheduled_at DESC LIMIT 200").fetchall()
    return page(request, "posts.html", posts=rows)


@app.post("/posts/{post_id}/publish", dependencies=[Depends(require_login)])
def post_publish_now(request: Request, post_id: int):
    results = jobs.publish_post(post_id)
    bad = [k for k, v in results.items() if not v.get("ok")]
    flash(request, f"Failed on: {', '.join(bad)}" if bad else "Published!", "error" if bad else "ok")
    return RedirectResponse("/posts", status_code=303)


@app.post("/posts/{post_id}/delete", dependencies=[Depends(require_login)])
def post_delete(request: Request, post_id: int):
    with db.connect() as conn:
        row = conn.execute("SELECT media_file, status FROM posts WHERE id=?", (post_id,)).fetchone()
        if row:
            conn.execute("DELETE FROM posts WHERE id=?", (post_id,))
    if row and row["media_file"]:
        (settings.media_dir / row["media_file"]).unlink(missing_ok=True)
    flash(request, "Removed from Social Hub (already-published posts stay on the platforms).")
    return RedirectResponse("/posts", status_code=303)


# ---- inbox ------------------------------------------------------------------

@app.get("/inbox", response_class=HTMLResponse, dependencies=[Depends(require_login)])
def inbox_page(request: Request, platform: str = "", show: str = "open"):
    q = "SELECT * FROM inbox WHERE 1=1"
    args: list = []
    if platform:
        q += " AND platform=?"
        args.append(platform)
    if show == "open":
        q += " AND replied=0"
    q += " ORDER BY created_at DESC LIMIT 300"
    with db.connect() as conn:
        rows = conn.execute(q, args).fetchall()
        conn.execute("UPDATE inbox SET seen=1 WHERE seen=0")
    return page(request, "inbox.html", items=rows, filter_platform=platform, show=show)


@app.post("/inbox/{item_id}/reply", dependencies=[Depends(require_login)])
def inbox_reply(request: Request, item_id: int, text: str = Form(...)):
    with db.connect() as conn:
        row = conn.execute("SELECT * FROM inbox WHERE id=?", (item_id,)).fetchone()
    if not row or not text.strip():
        raise HTTPException(404)
    item = dict(row)
    try:
        platform = get_platform(item["platform"])
        acc = db.get_account(item["platform"])
        if not acc:
            raise PlatformError(f"{platform.label} is not connected.")
        platform.reply(acc, item, text.strip())
    except PlatformError as exc:
        flash(request, f"Reply failed: {exc}", "error")
        return RedirectResponse("/inbox", status_code=303)
    with db.connect() as conn:
        conn.execute("UPDATE inbox SET replied=1, reply_text=? WHERE id=?", (text.strip(), item_id))
    flash(request, "Reply sent.")
    return RedirectResponse("/inbox", status_code=303)


@app.post("/inbox/{item_id}/done", dependencies=[Depends(require_login)])
def inbox_done(item_id: int):
    with db.connect() as conn:
        conn.execute("UPDATE inbox SET replied=1 WHERE id=?", (item_id,))
    return RedirectResponse("/inbox", status_code=303)


# ---- accounts ---------------------------------------------------------------

@app.get("/accounts", response_class=HTMLResponse, dependencies=[Depends(require_login)])
def accounts_page(request: Request):
    rows = [{"p": p, "acc": db.get_account(p.name), "redirect": settings.redirect_uri(p.name)}
            for p in all_platforms()]
    return page(request, "accounts.html", rows=rows)


@app.post("/connect/{name}", dependencies=[Depends(require_login)])
def connect_start(request: Request, name: str):
    try:
        platform = get_platform(name)
    except KeyError:
        raise HTTPException(404)
    if settings.demo_mode:
        db.save_account(name, **platform.exchange_code("demo"))
        jobs.sync_platform(platform)
        flash(request, f"{platform.label} connected (demo).")
        return RedirectResponse("/accounts", status_code=303)
    if not platform.configured():
        flash(request, f"Add the {platform.label} app keys to the settings first (see the guide below).", "error")
        return RedirectResponse("/accounts", status_code=303)
    state = secrets.token_urlsafe(24)
    with db.connect() as conn:
        conn.execute("INSERT INTO oauth_states (state, platform, created_at) VALUES (?,?,?)",
                     (state, name, db.now_iso()))
    return RedirectResponse(platform.auth_url(state), status_code=303)


@app.get("/connect/{name}/callback", dependencies=[Depends(require_login)])
def connect_callback(request: Request, name: str, code: str = "", state: str = "",
                     error: str = "", error_description: str = ""):
    with db.connect() as conn:
        row = conn.execute("SELECT * FROM oauth_states WHERE state=? AND platform=?", (state, name)).fetchone()
        conn.execute("DELETE FROM oauth_states WHERE state=? OR created_at<?",
                     (state, (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()))
    platform = get_platform(name)
    if error or not code:
        flash(request, f"{platform.label} connection cancelled: {error_description or error}", "error")
        return RedirectResponse("/accounts", status_code=303)
    if not row:
        flash(request, "That connection link expired. Please try again.", "error")
        return RedirectResponse("/accounts", status_code=303)
    try:
        fields = platform.exchange_code(code.split("#")[0])
        db.save_account(name, **fields, connected_at=db.now_iso())
    except PlatformError as exc:
        flash(request, f"Could not connect {platform.label}: {exc}", "error")
        return RedirectResponse("/accounts", status_code=303)
    try:
        jobs.sync_platform(platform)
    except Exception as exc:
        db.add_alert(f"Connected {platform.label}, but the first refresh failed: {exc}", name, "warning")
    flash(request, f"{platform.label} connected as {fields.get('username')}.")
    return RedirectResponse("/accounts", status_code=303)


@app.post("/accounts/{name}/disconnect", dependencies=[Depends(require_login)])
def disconnect(request: Request, name: str):
    db.delete_account(name)
    flash(request, "Disconnected. (You can also remove the app's access in that platform's settings.)")
    return RedirectResponse("/accounts", status_code=303)


@app.post("/sync", dependencies=[Depends(require_login)])
def sync_now(request: Request):
    jobs.sync_all()
    flash(request, "Refreshed stats and inbox.")
    return RedirectResponse(request.headers.get("referer") or "/", status_code=303)


# ---- alerts -----------------------------------------------------------------

@app.get("/alerts", response_class=HTMLResponse, dependencies=[Depends(require_login)])
def alerts_page(request: Request):
    with db.connect() as conn:
        rows = conn.execute("SELECT * FROM alerts ORDER BY id DESC LIMIT 300").fetchall()
        conn.execute("UPDATE alerts SET seen=1 WHERE seen=0")
    return page(request, "alerts.html", alerts=rows, settings=settings)


# ---- public media (Instagram/Threads download photos & videos from here) ----

@app.get("/media/{filename}")
def media(filename: str):
    path = (settings.media_dir / filename).resolve()
    if path.parent != settings.media_dir.resolve() or not path.is_file():
        raise HTTPException(404)
    return FileResponse(path)


@app.get("/healthz")
def health():
    return {"ok": True}
