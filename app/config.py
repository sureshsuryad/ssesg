"""App settings, read from environment variables (or a .env file)."""
import os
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


# On Render (which sets RENDER=true) the API is the public demo, so it is
# read-only and seeded unless READ_ONLY / SEED_DEMO are explicitly set to false.
_ON_RENDER = _flag("RENDER")
# Public demo: block every request that would change data (see app/main.py).
READ_ONLY = _flag("READ_ONLY", default=_ON_RENDER)
# Load the demo company at startup when the database has no companies yet.
SEED_DEMO = _flag("SEED_DEMO", default=_ON_RENDER)
