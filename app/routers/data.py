"""Data entry with an approval workflow: draft -> submitted -> approved / rejected."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import company_role, get_company, require_user
from app.models import Company, MetricValue, Site, User
from app.reference import metrics
from app.schemas import StatusChange, ValueIn, ValueOut, ValuesBulkIn
from app.services import audit

router = APIRouter(tags=["2. Data entry and approvals"])

TRANSITIONS = {"submit": ({"draft", "rejected"}, "submitted"),
               "approve": ({"submitted"}, "approved"),
               "reject": ({"submitted", "approved"}, "rejected")}
# Who may do each action: entering and submitting is data entry; approving and rejecting is for approvers.
ACTION_ROLE = {"submit": "data_entry", "approve": "approver", "reject": "approver"}


@router.get("/metrics")
def metric_catalogue():
    """Every metric with its unit and BRSR / BRSR Core / GRI / TCFD mapping. Use it to build the forms."""
    return list(metrics().values())


def upsert_values(db: Session, company: Company, fy: str, items: list[ValueIn], user: str,
                  method: str = "manual") -> list[MetricValue]:
    catalogue = metrics()
    saved = []
    for item in items:
        meta = catalogue.get(item.metric_code)
        if meta is None:
            raise HTTPException(422, f"Unknown metric_code {item.metric_code}. See GET /metrics")
        if item.value < 0:
            raise HTTPException(422, f"{item.metric_code}: value cannot be negative")
        if meta["unit"] == "bool" and item.value not in (0, 1):
            raise HTTPException(422, f"{item.metric_code}: use 1 for yes, 0 for no")
        if item.site_id is not None:
            site = db.get(Site, item.site_id)
            if site is None or site.company_id != company.id:
                raise HTTPException(422, f"Site {item.site_id} does not belong to this company")

        existing = db.scalars(select(MetricValue).where(
            MetricValue.company_id == company.id, MetricValue.fy == fy, MetricValue.metric_code == item.metric_code,
            MetricValue.site_id.is_(None) if item.site_id is None else MetricValue.site_id == item.site_id,
        )).first()
        if existing and existing.status == "approved":
            raise HTTPException(409, f"{item.metric_code} is approved and locked. Reject it first to change it.")

        before = {"value": existing.value, "status": existing.status} if existing else None
        row = existing or MetricValue(company_id=company.id, fy=fy, metric_code=item.metric_code,
                                      site_id=item.site_id, unit=meta["unit"])
        row.value = item.value
        row.status = "draft"
        row.source_document_id = item.source_document_id
        row.note = item.note
        row.entry_method = method
        row.updated_by = user
        db.add(row)
        db.flush()
        audit.log(db, user, "update" if existing else "create", "metric_value", row.id, company.id,
                  before=before, after={"metric": item.metric_code, "fy": fy, "value": item.value, "method": method,
                                        "source_document_id": item.source_document_id})
        saved.append(row)
    return saved


@router.put("/companies/{company_id}/values", response_model=list[ValueOut])
def save_values(body: ValuesBulkIn, company: Company = Depends(company_role("data_entry")),
                db: Session = Depends(get_db), user: User = Depends(require_user)):
    """Create or update many values at once (saved as draft)."""
    saved = upsert_values(db, company, body.fy, body.values, user.email)
    db.commit()
    return saved


@router.get("/companies/{company_id}/values", response_model=list[ValueOut])
def list_values(fy: str | None = None, status: str | None = None, company: Company = Depends(get_company),
                db: Session = Depends(get_db)):
    stmt = select(MetricValue).where(MetricValue.company_id == company.id)
    if fy:
        stmt = stmt.where(MetricValue.fy == fy)
    if status:
        stmt = stmt.where(MetricValue.status == status)
    return db.scalars(stmt.order_by(MetricValue.metric_code)).all()


@router.post("/companies/{company_id}/values/{action}", response_model=list[ValueOut])
def change_status(action: str, body: StatusChange, company: Company = Depends(company_role("data_entry")),
                  db: Session = Depends(get_db), user: User = Depends(require_user)):
    """action = submit | approve | reject. Approving and rejecting need the approver role."""
    if action not in TRANSITIONS:
        raise HTTPException(404, "Action must be submit, approve or reject")
    company_role(ACTION_ROLE[action])(company.id, db, user)
    if not body.value_ids:
        raise HTTPException(422, "Choose at least one value")
    allowed_from, new_status = TRANSITIONS[action]
    rows = db.scalars(select(MetricValue).where(MetricValue.id.in_(body.value_ids),
                                                MetricValue.company_id == company.id)).all()
    if len(rows) != len(set(body.value_ids)):
        raise HTTPException(404, "Some value ids were not found for this company")
    for r in rows:
        if r.status not in allowed_from:
            raise HTTPException(409, f"Value {r.id} is '{r.status}' and cannot be {action}ed")
        if action == "approve" and r.updated_by == user.email:
            raise HTTPException(403, f"Value {r.id}: the person who entered data cannot approve it (four-eyes rule)")
    for r in rows:
        before = r.status
        r.status = new_status
        audit.log(db, user.email, action, "metric_value", r.id, company.id, before={"status": before},
                  after={"status": new_status, "comment": body.comment})
    db.commit()
    return rows
