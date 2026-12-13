"""LESSON 1: Settings.

Every secret and option is read from environment variables (or a `.env` file),
never written in the code. Copy `.env.example` to `.env` and fill it in.
"""
import os
from pathlib import Path


def _load_dotenv(path: Path) -> None:
    if not path.exists():
        return
    for line in path.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


BASE_DIR = Path(__file__).resolve().parent.parent
_load_dotenv(BASE_DIR / ".env")


def env(name: str, default: str = "") -> str:
    return os.environ.get(name, default).strip()


class Settings:
    def __init__(self) -> None:
        self.demo_mode = env("DEMO_MODE", "false").lower() in ("1", "true", "yes")
        self.admin_password = env("ADMIN_PASSWORD")
        self.secret_key = env("SECRET_KEY")
        self.public_base_url = env("PUBLIC_BASE_URL", "http://localhost:8000").rstrip("/")
        self.data_dir = Path(env("DATA_DIR", str(BASE_DIR / "data")))
        self.timezone = env("TIMEZONE", "Asia/Kuala_Lumpur")

        self.instagram_app_id = env("INSTAGRAM_APP_ID")
        self.instagram_app_secret = env("INSTAGRAM_APP_SECRET")
        self.threads_app_id = env("THREADS_APP_ID")
        self.threads_app_secret = env("THREADS_APP_SECRET")
        self.tiktok_client_key = env("TIKTOK_CLIENT_KEY")
        self.tiktok_client_secret = env("TIKTOK_CLIENT_SECRET")
        self.linkedin_client_id = env("LINKEDIN_CLIENT_ID")
        self.linkedin_client_secret = env("LINKEDIN_CLIENT_SECRET")
        self.linkedin_org_id = env("LINKEDIN_ORG_ID")
        self.linkedin_api_version = env("LINKEDIN_API_VERSION", "202610")

        self.smtp_host = env("SMTP_HOST")
        self.smtp_port = int(env("SMTP_PORT", "587") or 587)
        self.smtp_user = env("SMTP_USER")
        self.smtp_password = env("SMTP_PASSWORD")
        self.alert_email_to = env("ALERT_EMAIL_TO")
        self.alert_keywords = [k.strip().lower() for k in env("ALERT_KEYWORDS").split(",") if k.strip()]
        self.follower_drop_alert = int(env("FOLLOWER_DROP_ALERT", "10") or 10)

    @property
    def media_dir(self) -> Path:
        return self.data_dir / "media"

    @property
    def db_path(self) -> Path:
        return self.data_dir / "socialhub.db"

    def redirect_uri(self, platform: str) -> str:
        return f"{self.public_base_url}/connect/{platform}/callback"

    def problems(self) -> list[str]:
        out = []
        if not self.admin_password:
            out.append("ADMIN_PASSWORD is not set: nobody can log in.")
        if not self.secret_key or len(self.secret_key) < 32:
            out.append("SECRET_KEY must be set to a random string of at least 32 characters.")
        return out


settings = Settings()
