from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_company
from app.models import Company
from app.routers.evidence import summary as evidence_summary
from app.services import aggregate, context, scope3

router = APIRouter(prefix="/companies/{company_id}", tags=["3. Analytics: emissions, score, quality, frameworks"])


@router.get("/dashboard")
def dashboard(fy: str, approved_only: bool = False, company: Company = Depends(get_company),
              db: Session = Depends(get_db)):
    """Everything the dashboard needs in one call."""
    ctx = context.build(db, company, fy, approved_only)
    em, prev = ctx["emissions"], ctx["previous_emissions"]
    s3 = scope3.calculate(aggregate.scope3_entries(db, company.id, fy, approved_only))
    ev = evidence_summary(db, company.id, fy)
    yoy = None
    if prev and prev["total_tco2e"]:
        yoy = round((em["total_tco2e"] - prev["total_tco2e"]) / prev["total_tco2e"] * 100, 1)
    return {
        "company": ctx["company"], "fy": fy, "years_available": aggregate.available_years(db, company.id),
        "values_entered": len(ctx["values"]),
        "score": {k: ctx["score"].get(k) for k in ("overall", "band", "pillars", "kpi_coverage_pct", "top_gaps",
                                                   "configured", "message")},
        "emissions": {k: v for k, v in em.items() if k != "lines"}, "emissions_yoy_pct": yoy,
        "quality": {k: ctx["quality"][k] for k in ("completeness_pct", "errors", "warnings", "ready_to_report")},
        "framework_coverage": {k: v["coverage_pct"] for k, v in ctx["frameworks"].items()},
        "evidence": {k: ev[k] for k in ("total", "levels", "evidence_coverage_pct", "verified_pct",
                                          "emission_inputs", "emission_inputs_evidenced")},
        "scope3": {k: s3[k] for k in ("total_tco2e", "entries", "complete", "missing_factors", "categories",
                                      "method_mix")},
    }


@router.get("/years")
def list_years(company: Company = Depends(get_company), db: Session = Depends(get_db)):
    """Financial years that have any data, oldest first."""
    return aggregate.available_years(db, company.id)


@router.get("/emissions")
def get_emissions(fy: str, approved_only: bool = False, company: Company = Depends(get_company),
                  db: Session = Depends(get_db)):
    return context.build(db, company, fy, approved_only)["emissions"]


@router.get("/score")
def get_score(fy: str, approved_only: bool = False, company: Company = Depends(get_company),
              db: Session = Depends(get_db)):
    return context.build(db, company, fy, approved_only)["score"]


@router.get("/quality")
def get_quality(fy: str, company: Company = Depends(get_company), db: Session = Depends(get_db)):
    return context.build(db, company, fy)["quality"]


@router.get("/frameworks")
def get_frameworks(fy: str, company: Company = Depends(get_company), db: Session = Depends(get_db)):
    return context.build(db, company, fy)["frameworks"]
