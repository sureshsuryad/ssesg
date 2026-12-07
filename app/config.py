"""App settings, read from environment variables (or a .env file)."""
import os
import secrets
from pathlib import Path


def _load_dotenv() -> None:
    env_file = Path(__file__).resolve().parent.parent / ".env"
    if not env_file.exists():
        return
    for line in env_file.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./esg_compass.db")
# Optional: when set, every request must send header  X-API-Key: <value>
API_KEY = os.getenv("API_KEY", "")
# AI: leave empty to run the AI endpoints in offline (rule-based) mode
ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "")
ANTHROPIC_MODEL = os.getenv("ANTHROPIC_MODEL", "claude-sonnet-5-5")
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",") if o.strip()]
DATA_DIR = Path(__file__).resolve().parent / "data"


def _flag(name: str, default: bool = False) -> bool:
    raw = os.getenv(name, "").strip().lower()
    if not raw:
        return default
    return raw in {"1", "true", "yes", "on"}


# On Render (which sets RENDER=true) the demo company is loaded unless SEED_DEMO=false.
_ON_RENDER = _flag("RENDER")
# Emergency switch: block every request that would change data (see app/main.py).
READ_ONLY = _flag("READ_ONLY")
# Load the demo company (and its two demo sign-ins) when the database has no companies yet.
SEED_DEMO = _flag("SEED_DEMO", default=_ON_RENDER)
# Anyone may create an account (and then their own company). Set ALLOW_SIGNUP=false to close it.
ALLOW_SIGNUP = _flag("ALLOW_SIGNUP", default=True)

# Signs login tokens. Set it in production; without it a random one is made at each start,
# which signs everyone out whenever the server restarts.
JWT_SECRET = os.getenv("JWT_SECRET", "").strip() or secrets.token_urlsafe(48)
JWT_SECRET_IS_RANDOM = not os.getenv("JWT_SECRET", "").strip()
# Optional platform admin created (or updated) at start-up; can see every company.
ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "").strip().lower()
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "")
