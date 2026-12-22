"""Scope 3 (value chain): entries with the same draft -> submitted -> approved workflow as other data."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import company_role, get_company, require_user
from app.models import Company, Document, Scope3Entry, Supplier, User
from app.reference import scope3_categories, scope3_factors, scope3_methods
from app.schemas import Scope3EntryIn, Scope3StatusChange, SupplierToScope3In
from app.services import aggregate, audit, scope3

router = APIRouter(tags=["5. Scope 3 (value chain)"])

TRANSITIONS = {"submit": ({"draft", "rejected"}, "submitted"),
               "approve": ({"submitted"}, "approved"),
               "reject": ({"submitted", "approved"}, "rejected")}
ACTION_ROLE = {"submit": "data_entry", "approve": "approver", "reject": "approver"}
EDITABLE = {"draft", "rejected"}


entry_dict = aggregate.scope3_entry_dict


def _audit_view(e: Scope3Entry) -> dict:
    return {k: v for k, v in entry_dict(e).items() if k not in ("id", "updated_by")}


def _unit_for(body: Scope3EntryIn) -> str:
    """Checks the method's inputs and returns the unit of the quantity."""
    if body.method == "supplier":
        if body.factor_key:
            raise HTTPException(422, "Supplier-specific entries are already in tCO2e: leave the factor empty")
        return "tCO2e"
    if not body.factor_key:
        raise HTTPException(422, f"Choose a {scope3_methods()[body.method]['label'].lower()} factor. "
                                 "The platform admin adds Scope 3 factors in Settings.")
    f = scope3_factors().get(body.factor_key)
    if f is None:
        raise HTTPException(422, f"No Scope 3 factor '{body.factor_key}' in Settings")
    if f["method"] != body.method:
        raise HTTPException(422, f"Factor '{f['label']}' is a {f['method']} factor, not {body.method}")
    return f["unit"]


def _check_document(db: Session, company: Company, doc_id: int | None):
    if doc_id is not None:
        doc = db.get(Document, doc_id)
        if doc is None or doc.company_id != company.id:
            raise HTTPException(422, "That evidence document does not belong to this company")


@router.get("/scope3/categories")
def categories():
    """The 15 GHG Protocol Scope 3 categories and the three ways to measure them."""
    return {"categories": [{"category": n, **c} for n, c in scope3_categories().items()],
            "methods": [{"method": m, **meta} for m, meta in scope3_methods().items()]}


@router.get("/companies/{company_id}/scope3")
def summary(fy: str, approved_only: bool = False, company: Company = Depends(get_company),
            db: Session = Depends(get_db)):
    """Scope 3 total, by category and by method, for a financial year."""
    result = scope3.calculate(aggregate.scope3_entries(db, company.id, fy, approved_only))
    return {"fy": fy, "approved_only": approved_only, **result}


@router.get("/companies/{company_id}/scope3/entries")
def list_entries(fy: str | None = None, status: str | None = None, company: Company = Depends(get_company),
                 db: Session = Depends(get_db)):
    stmt = select(Scope3Entry).where(Scope3Entry.company_id == company.id)
    if fy:
        stmt = stmt.where(Scope3Entry.fy == fy)
    if status:
        stmt = stmt.where(Scope3Entry.status == status)
    return [entry_dict(e) for e in db.scalars(stmt.order_by(Scope3Entry.fy, Scope3Entry.category, Scope3Entry.id)).all()]


@router.post("/companies/{company_id}/scope3/entries", status_code=201)
def add_entry(body: Scope3EntryIn, company: Company = Depends(company_role("data_entry")),
              db: Session = Depends(get_db), user: User = Depends(require_user)):
    unit = _unit_for(body)
    _check_document(db, company, body.source_document_id)
    e = Scope3Entry(company_id=company.id, unit=unit, status="draft", updated_by=user.email,
                    **body.model_dump(exclude={"factor_key"}), factor_key=body.factor_key or None)
    db.add(e)
    db.flush()
    audit.log(db, user.email, "create", "scope3_entry", e.id, company.id, after=_audit_view(e))
    db.commit()
    return entry_dict(e)


def _entry(db: Session, company: Company, entry_id: int) -> Scope3Entry:
    e = db.get(Scope3Entry, entry_id)
    if e is None or e.company_id != company.id:
        raise HTTPException(404, "Scope 3 entry not found")
    return e


@router.put("/companies/{company_id}/scope3/entries/{entry_id}")
def update_entry(entry_id: int, body: Scope3EntryIn, company: Company = Depends(company_role("data_entry")),
                 db: Session = Depends(get_db), user: User = Depends(require_user)):
    """Change a draft or rejected entry. It goes back to draft."""
    e = _entry(db, company, entry_id)
    if e.status not in EDITABLE:
        raise HTTPException(409, f"This entry is {e.status} and locked. Ask an approver to reject it first.")
    unit = _unit_for(body)
    _check_document(db, company, body.source_document_id)
    before = _audit_view(e)
    for k, v in body.model_dump().items():
        setattr(e, k, v)
    e.factor_key = body.factor_key or None
    e.unit, e.status, e.updated_by = unit, "draft", user.email
    audit.log(db, user.email, "update", "scope3_entry", e.id, company.id, before=before, after=_audit_view(e))
    db.commit()
    return entry_dict(e)


@router.delete("/companies/{company_id}/scope3/entries/{entry_id}", status_code=204)
def delete_entry(entry_id: int, company: Company = Depends(company_role("data_entry")),
                 db: Session = Depends(get_db), user: User = Depends(require_user)):
    e = _entry(db, company, entry_id)
    if e.status not in EDITABLE:
        raise HTTPException(409, f"This entry is {e.status}. Only draft or rejected entries can be deleted.")
    before = _audit_view(e)
    db.delete(e)
    audit.log(db, user.email, "delete", "scope3_entry", entry_id, company.id, before=before)
    db.commit()


@router.post("/companies/{company_id}/scope3/entries/{action}")
def change_status(action: str, body: Scope3StatusChange, company: Company = Depends(company_role("data_entry")),
                  db: Session = Depends(get_db), user: User = Depends(require_user)):
    """action = submit | approve | reject. Nobody approves an entry they entered or last changed."""
    if action not in TRANSITIONS:
        raise HTTPException(404, "Action must be submit, approve or reject")
    company_role(ACTION_ROLE[action])(company.id, db, user)
    if not body.entry_ids:
        raise HTTPException(422, "Choose at least one entry")
    rows = db.scalars(select(Scope3Entry).where(Scope3Entry.id.in_(body.entry_ids),
                                                Scope3Entry.company_id == company.id)).all()
    if len(rows) != len(set(body.entry_ids)):
        raise HTTPException(404, "Some entries were not found for this company")
    allowed_from, new_status = TRANSITIONS[action]
    for r in rows:
        if r.status not in allowed_from:
            raise HTTPException(409, f"Entry {r.id} is '{r.status}' and cannot be {action}ed")
        if action == "approve" and r.updated_by == user.email:
            raise HTTPException(403, f"Entry {r.id}: the person who entered it cannot approve it (four-eyes rule)")
    for r in rows:
        before = r.status
        r.status = new_status
        audit.log(db, user.email, action, "scope3_entry", r.id, company.id, before={"status": before},
                  after={"status": new_status, "comment": body.comment})
    db.commit()
    return [entry_dict(r) for r in rows]


@router.post("/companies/{company_id}/suppliers/{supplier_id}/scope3", status_code=201)
def supplier_to_scope3(supplier_id: int, body: SupplierToScope3In,
                       company: Company = Depends(company_role("data_entry")),
                       db: Session = Depends(get_db), user: User = Depends(require_user)):
    """Turn a supplier's answer (their tCO2e for what they supplied to you) into a draft Scope 3 entry."""
    s = db.get(Supplier, supplier_id)
    if s is None or s.company_id != company.id:
        raise HTTPException(404, "Supplier not found")
    allocated = (s.responses or {}).get("allocated_tco2e")
    if s.status != "responded" or allocated is None:
        raise HTTPException(409, f"{s.name} has not given the emissions of what they supplied to you yet. "
                                 "Send them the questionnaire link again.")
    dup = db.scalars(select(Scope3Entry.id).where(Scope3Entry.company_id == company.id,
                                                  Scope3Entry.supplier_id == s.id, Scope3Entry.fy == body.fy)).first()
    if dup is not None:
        raise HTTPException(409, f"{s.name} is already in Scope 3 for {body.fy} (entry {dup})")
    e = Scope3Entry(company_id=company.id, fy=body.fy, category=body.category, method="supplier",
                    description=f"Supplier: {s.name}", quantity=float(allocated), unit="tCO2e",
                    supplier_id=s.id, status="draft", updated_by=user.email,
                    note="Figure reported by the supplier through the questionnaire link")
    db.add(e)
    db.flush()
    audit.log(db, user.email, "create", "scope3_entry", e.id, company.id, after=_audit_view(e))
    db.commit()
    return entry_dict(e)
