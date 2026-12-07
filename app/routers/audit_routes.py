from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_company
from app.models import AuditLog, Company
from app.services import audit

router = APIRouter(prefix="/audit", tags=["8. Audit trail"])


@router.get("")
def list_audit(limit: int = 100, company: Company = Depends(get_company), db: Session = Depends(get_db)):
    """The audit trail of one company (?company_id=...). Only people who may see the company may read it."""
    stmt = (select(AuditLog).where(AuditLog.company_id == company.id)
            .order_by(AuditLog.id.desc()).limit(max(1, min(limit, 1000))))
    return [{"id": e.id, "at": e.created_at, "actor": e.actor, "action": e.action, "entity": e.entity,
             "entity_id": e.entity_id, "before": e.before, "after": e.after, "hash": e.hash[:12]}
            for e in db.scalars(stmt).all()]


@router.get("/verify")
def verify_chain(db: Session = Depends(get_db)):
    """Recomputes every hash. valid=false means someone edited the log directly in the database.

    Returns only counts, never the entries, so it is safe to show to anyone.
    """
    return audit.verify(db)
