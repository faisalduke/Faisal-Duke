import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
os.environ["DATA_DIR"] = tempfile.mkdtemp()
os.environ["ADMIN_PASSWORD"] = "test-password"
os.environ["SECRET_KEY"] = "x" * 40
os.environ["PUBLIC_BASE_URL"] = "https://hub.example.com"
os.environ["ALERT_KEYWORDS"] = "price,complaint"
for k in ("INSTAGRAM_APP_ID", "INSTAGRAM_APP_SECRET", "THREADS_APP_ID", "THREADS_APP_SECRET",
          "TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_SECRET", "LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET"):
    os.environ[k] = "k"
os.environ["LINKEDIN_ORG_ID"] = "42"
