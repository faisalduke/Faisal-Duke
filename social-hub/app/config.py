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
        # Brands managed by this hub, as key=Name pairs. Each brand has its own set of accounts.
        self.brands = []
        for part in env("BRANDS", "deuk=Deuk Gastronomy,faisal=Faisal Duke").split(","):
            key, _, label = part.partition("=")
            if key.strip():
                self.brands.append((key.strip().lower(), (label or key).strip()))
        # Brands whose LinkedIn is a personal profile rather than a company page.
        self.linkedin_personal_brands = {b.strip().lower() for b in env("LINKEDIN_PERSONAL_BRANDS", "faisal").split(",") if b.strip()}

        self.instagram_app_id = env("INSTAGRAM_APP_ID")
        self.instagram_app_secret = env("INSTAGRAM_APP_SECRET")
        self.threads_app_id = env("THREADS_APP_ID")
        self.threads_app_secret = env("THREADS_APP_SECRET")
        self.tiktok_client_key = env("TIKTOK_CLIENT_KEY")
        self.tiktok_client_secret = env("TIKTOK_CLIENT_SECRET")
        self.linkedin_client_id = env("LINKEDIN_CLIENT_ID")
        self.linkedin_client_secret = env("LINKEDIN_CLIENT_SECRET")
        self.linkedin_org_id = env("LINKEDIN_ORG_ID")
        # Personal LinkedIn profiles use LinkedIn's "Share on LinkedIn" product. If that product is on a
        # separate LinkedIn app, put its keys here; otherwise the company-page app keys are used.
        self.linkedin_personal_client_id = env("LINKEDIN_PERSONAL_CLIENT_ID") or self.linkedin_client_id
        self.linkedin_personal_client_secret = env("LINKEDIN_PERSONAL_CLIENT_SECRET") or self.linkedin_client_secret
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

    @property
    def default_brand(self) -> str:
        return self.brands[0][0]

    def brand_label(self, key: str) -> str:
        return dict(self.brands).get(key, key)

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
