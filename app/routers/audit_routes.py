from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_company
from app.models import AuditLog, Company
from app.services import audit

router = APIRouter(prefix="/audit", tags=["8. Audit trail"])


def _out(e: AuditLog) -> dict:
    return {"id": e.id, "at": e.created_at, "actor": e.actor, "action": e.action, "entity": e.entity,
            "entity_id": e.entity_id, "before": e.before, "after": e.after, "hash": e.hash[:12]}


@router.get("/settings")
def settings_audit(limit: int = 100, db: Session = Depends(get_db)):
    """Who changed the shared Settings (emission factors, sectors, scenarios), newest first."""
    stmt = (select(AuditLog).where(AuditLog.entity.like("setting:%"))
            .order_by(AuditLog.id.desc()).limit(max(1, min(limit, 1000))))
    return [_out(e) for e in db.scalars(stmt).all()]


@router.get("")
def list_audit(limit: int = 100, company: Company = Depends(get_company), db: Session = Depends(get_db)):
    """The audit trail of one company (?company_id=...). Only people who may see the company may read it."""
    stmt = (select(AuditLog).where(AuditLog.company_id == company.id)
            .order_by(AuditLog.id.desc()).limit(max(1, min(limit, 1000))))
    return [_out(e) for e in db.scalars(stmt).all()]


@router.get("/verify")
def verify_chain(db: Session = Depends(get_db)):
    """Recomputes every hash. valid=false means someone edited the log directly in the database.

    Returns only counts, never the entries, so it is safe to show to anyone.
    """
    return audit.verify(db)
