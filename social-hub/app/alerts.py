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


def raise_alert(message: str, platform: str | None = None, level: str = "info", email: bool = True) -> None:
    db.add_alert(message, platform, level)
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


def check_new_inbox_item(platform_label: str, item: dict) -> None:
    text = (item.get("text") or "").lower()
    hits = [k for k in settings.alert_keywords if k in text]
    kind = "message" if item["kind"] == "message" else "comment"
    if hits:
        raise_alert(f"{platform_label}: {kind} from @{item.get('author')} mentions "
                    f"{', '.join(hits)}: \"{item.get('text')}\"", item.get("platform"), "warning")
    elif kind == "message":
        raise_alert(f"{platform_label}: new message from @{item.get('author')}: \"{item.get('text')}\"",
                    item.get("platform"))


def check_followers(platform, previous: int | None, current: int | None) -> None:
    if previous is None or current is None:
        return
    drop = previous - current
    if drop >= settings.follower_drop_alert:
        raise_alert(f"{platform.label}: followers dropped by {drop} (from {previous} to {current}).",
                    platform.name, "warning")
