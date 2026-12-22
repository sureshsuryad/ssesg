"""ESG Compass API. Run:  uvicorn app.main:app --reload   then open http://localhost:8000/docs"""
import logging
import re
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import select

from app import config
from app.database import Base, SessionLocal, engine
from app.deps import require_api_key, require_user
from app.models import User
from app.routers import act, ai, analytics, audit_routes, auth, brsr, companies, data, evidence, firms, home, imports, insights, monthly, reports, scenarios, scope3, settings, suppliers
from app.services.ai import ai_enabled
from app.services.auth import hash_password

log = logging.getLogger("esg_compass")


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
    if not ensure_admin():
        log.warning("ADMIN_EMAIL / ADMIN_PASSWORD are not set: nobody can change Settings.")
    if config.JWT_SECRET_IS_RANDOM:
        log.warning("JWT_SECRET is not set: everyone is signed out whenever the server restarts.")
    yield


app = FastAPI(
    title="ESG Compass API",
    version="2.0.0",
    description="India-first ESG platform: one data entry -> ESG score, BRSR / GRI / TCFD reports, "
                "scenario analysis, AI agents, supplier module and a tamper-evident audit trail. "
                "Every reference value (emission factors, scenarios, benchmarks, weights) is entered in Settings. "
                "Sign in with POST /auth/login and send 'Authorization: Bearer <token>'.",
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
    """In READ_ONLY mode (maintenance), refuse every request that could change data."""
    if config.READ_ONLY and request.method not in ("GET", "HEAD", "OPTIONS"):
        safe = request.method == "POST" and any(p.match(request.url.path) for p in READ_ONLY_SAFE_POSTS)
        if not safe:
            return JSONResponse(status_code=403, content={
                "detail": "ESG Compass is in read-only mode for maintenance. Changes are switched off."})
    return await call_next(request)


app.add_middleware(CORSMiddleware, allow_origins=config.CORS_ORIGINS, allow_methods=["*"], allow_headers=["*"])

# Sign-up and sign-in need only the API key; every other router also needs a signed-in user.
app.include_router(auth.router, dependencies=[Depends(require_api_key)])
signed_in = [Depends(require_api_key), Depends(require_user)]
for r in (settings.router, firms.router, companies.router, home.router, data.router, monthly.router, imports.router, analytics.router, insights.router, scenarios.router, act.router, scope3.router,
          brsr.router, reports.router,
          ai.router, evidence.router, suppliers.router, audit_routes.router):
    app.include_router(r, dependencies=signed_in)
# Suppliers answer through their secret link, without an account.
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
            "api_key_required": bool(config.API_KEY), "admin_configured": bool(config.ADMIN_EMAIL)}
