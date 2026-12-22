"""Act: target details, reduction projects and the carbon credit register (kept apart from gross emissions)."""
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import company_role, get_company, require_user
from app.models import CarbonCredit, Company, Document, ReductionProject, Target, TargetDetail, User
from app.routers.scenarios import list_targets
from app.schemas import FY_PATTERN
from app.services import act, aggregate, audit, emissions

router = APIRouter(prefix="/companies/{company_id}", tags=["4. Scenarios, what-if and targets"])


class TargetDetailIn(BaseModel):
    scope: str = Field(default="s12", pattern=r"^(s12|s3)$")
    kind: str = Field(default="near_term", pattern=r"^(near_term|long_term|net_zero)$")
    sbti_status: str = Field(default="none", pattern=r"^(none|committed|validated)$")
    note: str | None = Field(default=None, max_length=2000)


class ProjectIn(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    lever: str
    scope: int = Field(ge=1, le=3)
    status: str = Field(default="idea", pattern=r"^(idea|planned|in_progress|done|dropped)$")
    start_fy: str | None = Field(default=None, pattern=FY_PATTERN)
    expected_tco2e_per_year: float = Field(ge=0)
    capex_inr: float | None = Field(default=None, ge=0)
    annual_saving_inr: float | None = Field(default=None, ge=0)
    life_years: int | None = Field(default=None, ge=1, le=50)
    owner: str | None = Field(default=None, max_length=200)
    note: str | None = Field(default=None, max_length=2000)


class CreditIn(BaseModel):
    registry: str = Field(min_length=2, max_length=100)
    project_name: str = Field(min_length=2, max_length=200)
    serial: str | None = Field(default=None, max_length=200)
    credit_type: str = Field(pattern=r"^(avoidance|removal)$")
    vintage: int = Field(ge=2000, le=2100)
    quantity_tco2e: float = Field(gt=0)
    status: str = Field(default="held", pattern=r"^(held|retired)$")
    retired_fy: str | None = Field(default=None, pattern=FY_PATTERN)
    source_document_id: int | None = None


def _project_out(p: ReductionProject) -> dict:
    return {k: getattr(p, k) for k in ("id", "name", "lever", "scope", "status", "start_fy", "expected_tco2e_per_year",
                                       "capex_inr", "annual_saving_inr", "life_years", "owner", "note", "updated_by")}


def _credit_out(c: CarbonCredit) -> dict:
    return {"registry": c.registry_name} | {k: getattr(c, k) for k in ("id", "project_name", "serial", "credit_type", "vintage",
                                       "quantity_tco2e", "status", "retired_fy", "source_document_id", "updated_by")}


@router.put("/targets/{target_id}/detail")
def set_target_detail(target_id: int, body: TargetDetailIn, company: Company = Depends(company_role("admin")),
                      db: Session = Depends(get_db), user: User = Depends(require_user)):
    """What the target covers (Scope 1+2 or 3), its type, and its SBTi status as the company states it."""
    t = db.get(Target, target_id)
    if t is None or t.company_id != company.id:
        raise HTTPException(404, "Target not found")
    d = db.scalars(select(TargetDetail).where(TargetDetail.target_id == target_id)).first()
    before = {"scope": d.scope, "kind": d.kind, "sbti_status": d.sbti_status} if d else None
    d = d or TargetDetail(target_id=target_id)
    for k, v in body.model_dump().items():
        setattr(d, k, v)
    db.add(d)
    db.flush()
    audit.log(db, user.email, "update" if before else "create", "target_detail", target_id, company.id,
              before=before, after=body.model_dump())
    db.commit()
    return body.model_dump()


@router.get("/act")
def act_summary(fy: str = Query(pattern=FY_PATTERN), company: Company = Depends(get_company),
                db: Session = Depends(get_db)):
    """One view of targets (with on-track check), reduction projects against the gap, and credits beside gross."""
    targets = list_targets(company, db)
    s12 = [t for t in targets if t["detail"]["scope"] == "s12" and t["progress"]["status"] != "no_data"]
    still = s12[0]["progress"]["still_to_cut_tco2e"] if s12 else None
    projects = [_project_out(p) for p in db.scalars(select(ReductionProject).where(
        ReductionProject.company_id == company.id).order_by(ReductionProject.id)).all()]
    credits = [_credit_out(c) for c in db.scalars(select(CarbonCredit).where(
        CarbonCredit.company_id == company.id).order_by(CarbonCredit.id)).all()]
    gross = emissions.calculate(aggregate.company_values(db, company.id, fy))
    return {"fy": fy, "targets": targets, "levers": act.LEVERS,
            "projects": act.projects_summary(projects, still),
            "credits": {**act.credits_summary(credits, fy, gross["total_tco2e"] if gross["complete"] else None),
                        "items": credits}}


def _check_lever(lever: str):
    if lever not in act.LEVERS:
        raise HTTPException(422, f"Choose a lever: {', '.join(act.LEVERS)}")


@router.post("/projects", status_code=201)
def add_project(body: ProjectIn, company: Company = Depends(company_role("data_entry")), db: Session = Depends(get_db),
                user: User = Depends(require_user)):
    _check_lever(body.lever)
    p = ReductionProject(company_id=company.id, updated_by=user.email, **body.model_dump())
    db.add(p)
    db.flush()
    audit.log(db, user.email, "create", "reduction_project", p.id, company.id, after=body.model_dump())
    db.commit()
    return _project_out(p)


@router.put("/projects/{project_id}")
def update_project(project_id: int, body: ProjectIn, company: Company = Depends(company_role("data_entry")),
                   db: Session = Depends(get_db), user: User = Depends(require_user)):
    _check_lever(body.lever)
    p = db.get(ReductionProject, project_id)
    if p is None or p.company_id != company.id:
        raise HTTPException(404, "Project not found")
    before = _project_out(p)
    for k, v in body.model_dump().items():
        setattr(p, k, v)
    p.updated_by = user.email
    audit.log(db, user.email, "update", "reduction_project", p.id, company.id, before=before, after=body.model_dump())
    db.commit()
    return _project_out(p)


@router.delete("/projects/{project_id}", status_code=204)
def delete_project(project_id: int, company: Company = Depends(company_role("admin")), db: Session = Depends(get_db),
                   user: User = Depends(require_user)):
    p = db.get(ReductionProject, project_id)
    if p is None or p.company_id != company.id:
        raise HTTPException(404, "Project not found")
    audit.log(db, user.email, "delete", "reduction_project", p.id, company.id, before=_project_out(p))
    db.delete(p)
    db.commit()


def _check_credit(db: Session, company: Company, body: CreditIn):
    if body.status == "retired" and not body.retired_fy:
        raise HTTPException(422, "Give the financial year the credits were retired for")
    if body.status == "held" and body.retired_fy:
        raise HTTPException(422, "Held credits have no retirement year")
    if body.source_document_id is not None:
        doc = db.get(Document, body.source_document_id)
        if doc is None or doc.company_id != company.id:
            raise HTTPException(404, "Document not found for this company")


@router.post("/credits", status_code=201)
def add_credit(body: CreditIn, company: Company = Depends(company_role("approver")), db: Session = Depends(get_db),
               user: User = Depends(require_user)):
    """Approvers record credits (registry, serial, vintage, type). Kept apart from gross emissions."""
    _check_credit(db, company, body)
    data = body.model_dump()
    c = CarbonCredit(company_id=company.id, updated_by=user.email, registry_name=data.pop("registry"), **data)
    db.add(c)
    db.flush()
    audit.log(db, user.email, "create", "carbon_credit", c.id, company.id, after=body.model_dump())
    db.commit()
    return _credit_out(c)


@router.put("/credits/{credit_id}")
def update_credit(credit_id: int, body: CreditIn, company: Company = Depends(company_role("approver")),
                  db: Session = Depends(get_db), user: User = Depends(require_user)):
    _check_credit(db, company, body)
    c = db.get(CarbonCredit, credit_id)
    if c is None or c.company_id != company.id:
        raise HTTPException(404, "Credit not found")
    if c.status == "retired" and body.status == "held":
        raise HTTPException(409, "Retired credits cannot be un-retired")
    before = _credit_out(c)
    data = body.model_dump()
    c.registry_name = data.pop("registry")
    for k, v in data.items():
        setattr(c, k, v)
    c.updated_by = user.email
    audit.log(db, user.email, "update", "carbon_credit", c.id, company.id, before=before, after=body.model_dump())
    db.commit()
    return _credit_out(c)
