from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import company_role, get_company, require_user
from app.models import Company, Site, Target, User
from app.schemas import ScenarioIn, TargetIn
from app.services import aggregate, audit, emissions, scenarios

router = APIRouter(prefix="/companies/{company_id}", tags=["4. Scenarios, what-if and targets"])


def _hazards(db: Session, company_id: int) -> list[list[str]]:
    return [s.hazards or [] for s in db.scalars(select(Site).where(Site.company_id == company_id)).all()]


@router.post("/scenarios")
def run_scenarios(body: ScenarioIn, company: Company = Depends(get_company), db: Session = Depends(get_db)):
    values = aggregate.company_values(db, company.id, body.fy)
    if not values:
        raise HTTPException(404, f"No data for {body.fy}")
    levers = body.levers.model_dump(exclude_none=True) if body.levers else None
    try:
        return scenarios.run(values, body.fy, body.annual_reduction_pct, levers, _hazards(db, company.id))
    except scenarios.ScenarioError as e:
        raise HTTPException(409, str(e))


@router.post("/targets", status_code=201)
def add_target(body: TargetIn, company: Company = Depends(company_role("admin")), db: Session = Depends(get_db),
               user: User = Depends(require_user)):
    t = Target(company_id=company.id, **body.model_dump())
    db.add(t)
    db.flush()
    audit.log(db, user.email, "create", "target", t.id, company.id, after=body.model_dump())
    db.commit()
    return {"id": t.id, **body.model_dump()}


@router.delete("/targets/{target_id}", status_code=204)
def delete_target(target_id: int, company: Company = Depends(company_role("admin")), db: Session = Depends(get_db),
                  user: User = Depends(require_user)):
    t = db.get(Target, target_id)
    if t is None or t.company_id != company.id:
        raise HTTPException(404, "Target not found")
    before = {"name": t.name, "base_fy": t.base_fy, "target_year": t.target_year, "reduction_pct": t.reduction_pct}
    db.delete(t)
    audit.log(db, user.email, "delete", "target", target_id, company.id, before=before)
    db.commit()


@router.get("/targets")
def list_targets(company: Company = Depends(get_company), db: Session = Depends(get_db)):
    """Each target with its straight-line pathway and progress from actual data."""
    out = []
    for t in db.scalars(select(Target).where(Target.company_id == company.id)).all():
        base_result = emissions.calculate(aggregate.company_values(db, company.id, t.base_fy))
        base = base_result["total_tco2e"]
        base_year = scenarios.fy_end_year(t.base_fy)
        actuals = []
        for fy in aggregate.available_years(db, company.id):
            result = emissions.calculate(aggregate.company_values(db, company.id, fy))
            total = result["total_tco2e"]
            actuals.append({"fy": fy, "tco2e": total, "complete": result["complete"],
                            "reduction_vs_base_pct": round((base - total) / base * 100, 1) if base else None})
        out.append({"id": t.id, "name": t.name, "base_fy": t.base_fy, "base_tco2e": base, "target_year": t.target_year,
                    "reduction_pct": t.reduction_pct, "complete": base_result["complete"],
                    "missing_factors": base_result["missing_factors"],
                    "pathway": scenarios.net_zero_pathway(base, base_year, t.target_year, t.reduction_pct),
                    "actuals": actuals})
    return out
