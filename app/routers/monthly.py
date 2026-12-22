"""Monthly data by site, data owners and the task list ("what do I still owe, and by when")."""
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import company_role, get_company, require_user
from app.models import Company, DataOwner, Membership, MetricValue, MonthlyValue, Site, User
from app.reference import metrics
from app.routers.data import upsert_values
from app.routers.home import profile_of
from app.schemas import FY_PATTERN, ValueIn
from app.services import audit, insights, monthly, units

router = APIRouter(prefix="/companies/{company_id}", tags=["2. Data entry and approvals"])


class MonthEntry(BaseModel):
    metric_code: str
    month: int = Field(ge=1, le=12)
    value: float | None = None  # None removes the month
    unit: str | None = None  # defaults to the metric's unit


class MonthlyIn(BaseModel):
    fy: str = Field(pattern=FY_PATTERN)
    site_id: int | None = None
    entries: list[MonthEntry] = Field(max_length=500)


class RollupIn(BaseModel):
    fy: str = Field(pattern=FY_PATTERN)
    site_id: int | None = None
    metric_codes: list[str] = Field(min_length=1)


class OwnerIn(BaseModel):
    metric_code: str
    site_id: int | None = None
    email: str = Field(min_length=5, max_length=200)
    frequency: str = Field(default="monthly", pattern=r"^(monthly|yearly)$")
    due_days: int = Field(default=15, ge=0, le=120)


def _site(db: Session, company: Company, site_id: int | None) -> Site | None:
    if site_id is None:
        return None
    site = db.get(Site, site_id)
    if site is None or site.company_id != company.id:
        raise HTTPException(422, f"Site {site_id} does not belong to this company")
    return site


def _monthly_metrics() -> dict[str, dict]:
    return {c: m for c, m in metrics().items() if m["unit"] in monthly.MONTHLY_UNITS}


def _yearly_row(db: Session, company_id: int, fy: str, code: str, site_id: int | None) -> MetricValue | None:
    return db.scalars(select(MetricValue).where(
        MetricValue.company_id == company_id, MetricValue.fy == fy, MetricValue.metric_code == code,
        MetricValue.site_id.is_(None) if site_id is None else MetricValue.site_id == site_id)).first()


@router.get("/monthly")
def get_monthly(fy: str = Query(pattern=FY_PATTERN), site_id: int | None = None,
                company: Company = Depends(get_company), db: Session = Depends(get_db)):
    """The month-by-month worksheet for one site (or the company level) and year, with totals."""
    _site(db, company, site_id)
    period = profile_of(db, company.id)["reporting_period"]
    rows = db.scalars(select(MonthlyValue).where(MonthlyValue.company_id == company.id, MonthlyValue.fy == fy,
                                                 MonthlyValue.site_key == (site_id or 0))).all()
    by_metric: dict[str, dict[int, MonthlyValue]] = {}
    for r in rows:
        by_metric.setdefault(r.metric_code, {})[r.month] = r
    out = []
    for code, m in _monthly_metrics().items():
        got = by_metric.get(code, {})
        yearly = _yearly_row(db, company.id, fy, code, site_id)
        out.append({
            "metric_code": code, "label": m["label"], "unit": m["unit"], "pillar": m["pillar"],
            "units": units.choices(m["unit"]),
            "months": [{"month": i, "value": got[i].value if i in got else None,
                        "entered": f"{got[i].entered_value:g} {got[i].entered_unit}" if i in got else None}
                       for i in range(1, 13)],
            "rollup": monthly.rollup({i: r.value for i, r in got.items()}, fy, period),
            "unusual": insights.unusual_months({i: r.value for i, r in got.items()}),
            "yearly": {"value": yearly.value, "status": yearly.status, "method": yearly.entry_method} if yearly else None,
        })
    return {"fy": fy, "site_id": site_id, "period": period, "unusual_rule": insights.UNUSUAL_RULE,
            "months": [{"month": m["month"], "label": m["label"]} for m in monthly.months(fy, period)],
            "metrics": out}


@router.put("/monthly")
def save_monthly(body: MonthlyIn, company: Company = Depends(company_role("data_entry")),
                 db: Session = Depends(get_db), user: User = Depends(require_user)):
    """Save month values (any unit with a definition, converted to the metric's unit). value null removes a month."""
    _site(db, company, body.site_id)
    allowed = _monthly_metrics()
    saved = removed = 0
    for e in body.entries:
        meta = allowed.get(e.metric_code)
        if meta is None:
            raise HTTPException(422, f"{e.metric_code} is not entered monthly. Monthly metrics: {', '.join(allowed)}")
        yearly = _yearly_row(db, company.id, body.fy, e.metric_code, body.site_id)
        if yearly and yearly.status == "approved":
            raise HTTPException(409, f"{meta['label']} for {body.fy} is approved and locked. Reject it first to change months.")
        row = db.scalars(select(MonthlyValue).where(
            MonthlyValue.company_id == company.id, MonthlyValue.fy == body.fy, MonthlyValue.metric_code == e.metric_code,
            MonthlyValue.site_key == (body.site_id or 0), MonthlyValue.month == e.month)).first()
        if e.value is None:
            if row:
                audit.log(db, user.email, "delete", "monthly_value", row.id, company.id,
                          before={"metric": e.metric_code, "month": e.month, "value": row.value})
                db.delete(row)
                removed += 1
            continue
        if e.value < 0:
            raise HTTPException(422, f"{meta['label']}: a month cannot be negative")
        unit = e.unit or meta["unit"]
        try:
            value = units.convert(e.value, unit, meta["unit"])
        except ValueError as err:
            raise HTTPException(422, f"{meta['label']}: {err}")
        before = {"value": row.value} if row else None
        row = row or MonthlyValue(company_id=company.id, site_id=body.site_id, site_key=body.site_id or 0,
                                  fy=body.fy, metric_code=e.metric_code, month=e.month)
        row.value, row.entered_value, row.entered_unit, row.updated_by = value, e.value, unit, user.email
        db.add(row)
        db.flush()
        audit.log(db, user.email, "update" if before else "create", "monthly_value", row.id, company.id, before=before,
                  after={"metric": e.metric_code, "fy": body.fy, "month": e.month, "value": value,
                         "entered": f"{e.value:g} {unit}", "site_id": body.site_id})
        saved += 1
    db.commit()
    return {"saved": saved, "removed": removed}


@router.post("/monthly/rollup")
def rollup_to_year(body: RollupIn, company: Company = Depends(company_role("data_entry")),
                   db: Session = Depends(get_db), user: User = Depends(require_user)):
    """Sum all 12 months into the yearly value as a draft (entry_method "monthly"). Refuses if a month is missing."""
    _site(db, company, body.site_id)
    period = profile_of(db, company.id)["reporting_period"]
    allowed = _monthly_metrics()
    items, problems = [], []
    for code in body.metric_codes:
        if code not in allowed:
            raise HTTPException(422, f"{code} is not entered monthly")
        rows = db.scalars(select(MonthlyValue).where(
            MonthlyValue.company_id == company.id, MonthlyValue.fy == body.fy, MonthlyValue.metric_code == code,
            MonthlyValue.site_key == (body.site_id or 0))).all()
        r = monthly.rollup({x.month: x.value for x in rows}, body.fy, period)
        if not r["complete"]:
            problems.append(f"{allowed[code]['label']}: missing {', '.join(r['missing'])}")
            continue
        items.append(ValueIn(metric_code=code, value=round(r["total"], 6), site_id=body.site_id,
                             note=f"Sum of 12 months ({r['span']})."))
    if problems:
        raise HTTPException(422, {"message": "Every month is needed before the year can be added up. Nothing was saved.",
                                  "errors": problems})
    saved = upsert_values(db, company, body.fy, items, user.email, method="monthly")
    db.commit()
    return {"saved": [{"metric_code": s.metric_code, "value": s.value, "status": s.status} for s in saved]}


# ---- Data owners and tasks ---------------------------------------------------------------

def _owner_out(db: Session, o: DataOwner) -> dict:
    meta = metrics().get(o.metric_code, {})
    site = db.get(Site, o.site_id) if o.site_id else None
    user = db.get(User, o.user_id)
    return {"id": o.id, "metric_code": o.metric_code, "label": meta.get("label", o.metric_code),
            "site_id": o.site_id, "site": site.name if site else None, "email": user.email if user else "",
            "name": user.name if user else "", "frequency": o.frequency, "due_days": o.due_days}


@router.get("/owners")
def list_owners(company: Company = Depends(get_company), db: Session = Depends(get_db)):
    """Who provides which metric, how often and how many days after the period it is due."""
    rows = db.scalars(select(DataOwner).where(DataOwner.company_id == company.id).order_by(DataOwner.id)).all()
    return [_owner_out(db, o) for o in rows]


@router.put("/owners")
def set_owner(body: OwnerIn, company: Company = Depends(company_role("admin")), db: Session = Depends(get_db),
              user: User = Depends(require_user)):
    """Admins assign a metric (optionally for one site) to a team member with data-entry rights."""
    meta = metrics().get(body.metric_code)
    if meta is None:
        raise HTTPException(422, f"Unknown metric_code {body.metric_code}")
    if body.frequency == "monthly" and meta["unit"] not in monthly.MONTHLY_UNITS:
        raise HTTPException(422, f"{meta['label']} is entered once a year. Choose frequency 'yearly'.")
    _site(db, company, body.site_id)
    owner = db.scalars(select(User).where(User.email == body.email.strip().lower())).first()
    role = owner and db.scalars(select(Membership.role).where(Membership.user_id == owner.id,
                                                             Membership.company_id == company.id)).first()
    if owner is None or role not in ("data_entry", "approver", "admin"):
        raise HTTPException(422, f"{body.email} is not a team member who can enter data. Add them on the Team page first.")
    row = db.scalars(select(DataOwner).where(DataOwner.company_id == company.id, DataOwner.metric_code == body.metric_code,
                                             DataOwner.site_key == (body.site_id or 0))).first()
    before = _owner_out(db, row) if row else None
    row = row or DataOwner(company_id=company.id, metric_code=body.metric_code, site_id=body.site_id,
                           site_key=body.site_id or 0, created_by=user.email)
    row.user_id, row.frequency, row.due_days = owner.id, body.frequency, body.due_days
    db.add(row)
    db.flush()
    audit.log(db, user.email, "update" if before else "create", "data_owner", row.id, company.id,
              before=before, after=body.model_dump())
    db.commit()
    return _owner_out(db, row)


@router.delete("/owners/{owner_id}", status_code=204)
def remove_owner(owner_id: int, company: Company = Depends(company_role("admin")), db: Session = Depends(get_db),
                 user: User = Depends(require_user)):
    row = db.get(DataOwner, owner_id)
    if row is None or row.company_id != company.id:
        raise HTTPException(404, "Owner not found")
    audit.log(db, user.email, "delete", "data_owner", row.id, company.id, before=_owner_out(db, row))
    db.delete(row)
    db.commit()


def open_tasks(db: Session, company: Company, fy: str, today: date, email: str | None = None) -> list[dict]:
    owners = [_owner_out(db, o) for o in db.scalars(select(DataOwner).where(DataOwner.company_id == company.id)).all()]
    if email:
        owners = [o for o in owners if o["email"] == email]
    entered = {(r.metric_code, r.site_id, r.month) for r in db.scalars(select(MonthlyValue).where(
        MonthlyValue.company_id == company.id, MonthlyValue.fy == fy)).all()}
    yearly = {(r.metric_code, r.site_id): r.status for r in db.scalars(select(MetricValue).where(
        MetricValue.company_id == company.id, MetricValue.fy == fy)).all()}
    return monthly.tasks(owners, entered, yearly, fy, today, profile_of(db, company.id)["reporting_period"])


@router.get("/tasks")
def tasks(fy: str = Query(pattern=FY_PATTERN), mine: bool = True, company: Company = Depends(get_company),
          db: Session = Depends(get_db), user: User = Depends(require_user)):
    """Open data tasks: sent back, overdue, or due within two weeks. mine=false lists the whole team's."""
    items = open_tasks(db, company, fy, date.today(), user.email if mine else None)
    return {"fy": fy, "today": date.today().isoformat(), "tasks": items,
            "counts": {s: sum(t["state"] == s for t in items) for s in ("sent_back", "overdue", "due_soon")}}
