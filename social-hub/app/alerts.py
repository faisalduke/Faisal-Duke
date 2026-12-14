"""LESSON 4: Alerts.

Alerts always appear on the dashboard. If SMTP_* and ALERT_EMAIL_TO are set,
they are emailed too.
"""
import logging
import smtplib
from email.message import EmailMessage

from . import db
from .config import settings

log = logging.getLogger("socialhub.alerts")


def raise_alert(message: str, platform: str | None = None, level: str = "info", email: bool = True,
                brand: str | None = None) -> None:
    db.add_alert(message, platform, level, brand)
    if email:
        send_email(f"[Social Hub] {message[:80]}", message)


def send_email(subject: str, body: str) -> bool:
    if not (settings.smtp_host and settings.alert_email_to):
        return False
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = settings.smtp_user or settings.alert_email_to
    msg["To"] = settings.alert_email_to
    msg.set_content(body)
    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=20) as s:
            s.starttls()
            if settings.smtp_user:
                s.login(settings.smtp_user, settings.smtp_password)
            s.send_message(msg)
        return True
    except Exception as exc:  # never let email trouble stop the app
        log.warning("Alert email failed: %s", exc)
        return False


def check_new_inbox_item(platform, item: dict) -> None:
    """platform: the connector the item came from (its .display names brand and network)."""
    where = platform.display
    text = (item.get("text") or "").lower()
    hits = [k for k in settings.alert_keywords if k in text]
    kind = "message" if item["kind"] == "message" else "comment"
    if hits:
        raise_alert(f"{where}: {kind} from @{item.get('author')} mentions "
                    f"{', '.join(hits)}: \"{item.get('text')}\"", platform.name, "warning", brand=platform.brand)
    elif kind == "message":
        raise_alert(f"{where}: new message from @{item.get('author')}: \"{item.get('text')}\"",
                    platform.name, brand=platform.brand)


def check_followers(platform, previous: int | None, current: int | None) -> None:
    if previous is None or current is None:
        return
    drop = previous - current
    if drop >= settings.follower_drop_alert:
        raise_alert(f"{platform.display}: followers dropped by {drop} (from {previous} to {current}).",
                    platform.name, "warning", brand=platform.brand)
