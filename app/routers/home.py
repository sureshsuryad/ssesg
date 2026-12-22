"""Company profile (how it reports) and Home: the reporting journey with one next step for this person."""
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import company_role, get_company, require_user, role_of
from app.models import Company, CompanyProfile, Membership, MetricValue, MonthlyValue, Site, User
from app.reference import metrics
from app.schemas import FY_PATTERN
from app.services import aggregate, audit, context, journey, provenance

router = APIRouter(prefix="/companies/{company_id}", tags=["1. Companies, sites and members"])

MODULES = {
    "scope3": "Scope 3 (value chain)",
    "suppliers": "Supplier questionnaires",
    "act": "Targets and scenarios",
    "ai": "AI assistant",
}

class ProfileIn(BaseModel):
    country: str = Field(default="IN", pattern=r"^[A-Z]{2}$")
    currency: str = Field(default="INR", pattern=r"^[A-Z]{3}$")
    reporting_period: str = Field(default="apr_mar", pattern=r"^(apr_mar|jan_dec)$")
    base_year: str | None = Field(default=None, pattern=FY_PATTERN)
    boundary: str = Field(default="operational_control", pattern=r"^(operational_control|financial_control|equity_share)$")
    modules: list[str] = Field(default_factory=lambda: list(MODULES))
    # Simple mode shows only Collect, Review and Report in the menu. Stored as "simple" in the modules list
    # (no new column needed); new companies start in simple mode.
    simple: bool = True


def profile_of(db: Session, company_id: int) -> dict:
    p = db.scalars(select(CompanyProfile).where(CompanyProfile.company_id == company_id)).first()
    if p is None:  # a new company: everything on, simple menu, setup not finished
        return {**ProfileIn().model_dump(), "setup_done": False}
    return {"country": p.country, "currency": p.currency, "reporting_period": p.reporting_period,
            "base_year": p.base_year, "boundary": p.boundary,
            "modules": [m for m in p.modules if m in MODULES], "simple": SIMPLE in p.modules,
            "setup_done": p.setup_done}


SIMPLE = "simple"


@router.get("/profile")
def get_profile(company: Company = Depends(get_company), db: Session = Depends(get_db)):
    """How this company reports, and the modules it has switched on."""
    return {**profile_of(db, company.id), "available_modules": MODULES}


@router.put("/profile")
def save_profile(body: ProfileIn, company: Company = Depends(company_role("admin")), db: Session = Depends(get_db),
                 user: User = Depends(require_user)):
    """Company admins set country, currency, reporting period, base year, boundary and modules."""
    unknown = [m for m in body.modules if m not in MODULES]
    if unknown:
        raise HTTPException(422, f"Unknown module(s): {', '.join(unknown)}. Choose from {', '.join(MODULES)}")
    p = db.scalars(select(CompanyProfile).where(CompanyProfile.company_id == company.id)).first()
    before = profile_of(db, company.id) if p else None
    if p is None:
        p = CompanyProfile(company_id=company.id)
        db.add(p)
    data = body.model_dump()
    simple = data.pop("simple")
    data["modules"] = data["modules"] + ([SIMPLE] if simple else [])
    for k, v in data.items():
        setattr(p, k, v)
    p.setup_done = True
    p.updated_by = user.email
    db.flush()
    audit.log(db, user.email, "update" if before else "create", "company_profile", p.id, company.id,
              before=before, after=body.model_dump())
    db.commit()
    return {**profile_of(db, company.id), "available_modules": MODULES}


def _my_tasks(db: Session, company: Company, fy: str, email: str) -> list[dict]:
    from datetime import date

    from app.routers.monthly import open_tasks  # monthly imports this module
    return open_tasks(db, company, fy, date.today(), email)


@router.get("/home")
def home(fy: str = Query(pattern=FY_PATTERN), company: Company = Depends(get_company), db: Session = Depends(get_db),
         user: User = Depends(require_user)):
    """The reporting journey for one year and the ONE next step for the signed-in person."""
    return journey_for(db, company, fy, user.email, role_of(db, user, company) or "viewer")


def journey_for(db: Session, company: Company, fy: str, email: str, role: str) -> dict:
    """Home's journey for one company and person (also used by the consulting firm's portfolio)."""
    catalogue = metrics()
    rows = db.scalars(select(MetricValue).where(MetricValue.company_id == company.id, MetricValue.fy == fy)).all()
    filled_codes = {r.metric_code for r in rows}
    ctx = context.build(db, company, fy)
    ev = provenance.summarise(aggregate.evidence_rows(db, company.id, fy), catalogue)
    core = ctx["frameworks"].get("brsr_core", {}).get("coverage_pct")
    return journey.build(
        role=role, fy=fy,
        setup={"profile_done": profile_of(db, company.id)["setup_done"],
               "sites": db.scalar(select(func.count()).select_from(Site).where(Site.company_id == company.id)) or 0,
               "members": db.scalar(select(func.count()).select_from(Membership)
                                    .where(Membership.company_id == company.id)) or 0},
        collect={"filled": len(filled_codes & set(catalogue)), "total_metrics": len(catalogue),
                 "required_missing": [m["label"] for c, m in catalogue.items()
                                      if m.get("required") and c not in filled_codes],
                 "drafts_mine": sum(r.status == "draft" and r.updated_by == email for r in rows),
                 "drafts": sum(r.status == "draft" for r in rows),
                 "overdue_mine": sum(t["state"] == "overdue" for t in _my_tasks(db, company, fy, email))},
        review={"rows": len(rows), "submitted": sum(r.status == "submitted" for r in rows),
                "approved": sum(r.status == "approved" for r in rows),
                "rejected_mine": sum(r.status == "rejected" and r.updated_by == email for r in rows),
                "quality_errors": ctx["quality"]["errors"], "evidence_pct": ev["evidence_coverage_pct"]},
        report={"brsr_core_pct": core, "ready_to_report": ctx["quality"]["ready_to_report"] and bool(rows)},
    ) | {"profile": profile_of(db, company.id),
         "start": {"profile_done": profile_of(db, company.id)["setup_done"],
                   "sites": db.scalar(select(func.count()).select_from(Site).where(Site.company_id == company.id)) or 0,
                   "members": db.scalar(select(func.count()).select_from(Membership)
                                        .where(Membership.company_id == company.id)) or 0,
                   "values": len(rows) + (db.scalar(select(func.count()).select_from(MonthlyValue).where(
                       MonthlyValue.company_id == company.id, MonthlyValue.fy == fy)) or 0), "sent": sum(r.status in ("submitted", "approved") for r in rows)},
         "required_missing": len([1 for c, m in catalogue.items() if m.get("required") and c not in filled_codes])}
