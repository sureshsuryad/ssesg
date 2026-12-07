"""ESG Compass API. Run:  uvicorn app.main:app --reload   then open http://localhost:8000/docs"""
from contextlib import asynccontextmanager

import logging
import re

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import select

from app import config
from app.database import Base, SessionLocal, engine
from app.models import Company, User
from app.deps import require_api_key
from app.routers import ai, analytics, audit_routes, auth, companies, data, reports, scenarios, suppliers
from app.services.ai import ai_enabled
from app.services.auth import hash_password

log = logging.getLogger("esg_compass")


def seed_if_empty() -> bool:
    """Load the demo company when SEED_DEMO is on and there are no companies yet."""
    if not config.SEED_DEMO:
        return False
    with SessionLocal() as db:
        if db.scalars(select(Company.id).limit(1)).first() is not None:
            return False
    from scripts.seed_demo import seed
    seed()
    return True


def ensure_admin() -> bool:
    """Create the platform admin from ADMIN_EMAIL / ADMIN_PASSWORD, or reset their password."""
    if not (config.ADMIN_EMAIL and config.ADMIN_PASSWORD):
        return False
    with SessionLocal() as db:
        user = db.scalars(select(User).where(User.email == config.ADMIN_EMAIL)).first()
        if user is None:
            user = User(email=config.ADMIN_EMAIL, name="Platform admin", password_hash="")
            db.add(user)
        user.is_admin = True
        user.password_hash = hash_password(config.ADMIN_PASSWORD)
        db.commit()
    return True


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(engine)
    seed_if_empty()
    ensure_admin()
    if config.JWT_SECRET_IS_RANDOM:
        log.warning("JWT_SECRET is not set: everyone is signed out whenever the server restarts.")
    yield


app = FastAPI(
    title="ESG Compass API",
    version="1.0.0",
    description="India-first ESG platform: one data entry -> ESG score, BRSR / GRI / TCFD reports, "
                "scenario analysis, AI agents, supplier module and a tamper-evident audit trail.",
    lifespan=lifespan,
)
# POST endpoints that only calculate or read, and never save anything.
READ_ONLY_SAFE_POSTS = [
    re.compile(r"^/auth/login$"),
    re.compile(r"^/companies/\d+/scenarios$"),
    re.compile(r"^/companies/\d+/ai/(copilot|draft|check-claim)$"),
    re.compile(r"^/companies/\d+/documents/\d+/extract$"),
]


@app.middleware("http")
async def read_only_guard(request: Request, call_next):
    """In READ_ONLY mode (public demo), refuse every request that could change data."""
    if config.READ_ONLY and request.method not in ("GET", "HEAD", "OPTIONS"):
        safe = request.method == "POST" and any(p.match(request.url.path) for p in READ_ONLY_SAFE_POSTS)
        if not safe:
            return JSONResponse(status_code=403, content={
                "detail": "This is a read-only demo. Changes are switched off."})
    return await call_next(request)


app.add_middleware(CORSMiddleware, allow_origins=config.CORS_ORIGINS, allow_methods=["*"], allow_headers=["*"])

secured = [Depends(require_api_key)]
for r in (auth.router, companies.router, data.router, analytics.router, scenarios.router, reports.router, ai.router,
          suppliers.router, audit_routes.router):
    app.include_router(r, dependencies=secured)
app.include_router(suppliers.portal)


@app.get("/", tags=["0. System"])
def root():
    """A friendly answer for anyone who opens the API's address in a browser."""
    return {"service": "ESG Compass API",
            "message": "This is the API behind the ESG Compass website, not the website itself.",
            "health": "/health", "docs": "/docs"}


@app.get("/health", tags=["0. System"])
def health():
    return {"status": "ok", "ai_mode": "claude" if ai_enabled() else "offline", "read_only": config.READ_ONLY,
            "signup_open": config.ALLOW_SIGNUP, "database": engine.dialect.name,
            "api_key_required": bool(config.API_KEY) and not config.READ_ONLY}
