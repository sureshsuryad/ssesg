"""ESG Compass API. Run:  uvicorn app.main:app --reload   then open http://localhost:8000/docs"""
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import config
from app.database import Base, engine
from app.deps import require_api_key
from app.routers import ai, analytics, audit_routes, companies, data, reports, scenarios, suppliers
from app.services.ai import ai_enabled


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(engine)
    yield


app = FastAPI(
    title="ESG Compass API",
    version="1.0.0",
    description="India-first ESG platform: one data entry -> ESG score, BRSR / GRI / TCFD reports, "
                "scenario analysis, AI agents, supplier module and a tamper-evident audit trail.",
    lifespan=lifespan,
)
app.add_middleware(CORSMiddleware, allow_origins=config.CORS_ORIGINS, allow_methods=["*"], allow_headers=["*"])

secured = [Depends(require_api_key)]
for r in (companies.router, data.router, analytics.router, scenarios.router, reports.router, ai.router,
          suppliers.router, audit_routes.router):
    app.include_router(r, dependencies=secured)
app.include_router(suppliers.portal)


@app.get("/health", tags=["0. System"])
def health():
    return {"status": "ok", "ai_mode": "claude" if ai_enabled() else "offline"}
