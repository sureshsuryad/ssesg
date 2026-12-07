from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import AuditLog
from app.services import audit

router = APIRouter(prefix="/audit", tags=["8. Audit trail"])


@router.get("")
def list_audit(company_id: int | None = None, limit: int = 100, db: Session = Depends(get_db)):
    stmt = select(AuditLog).order_by(AuditLog.id.desc()).limit(min(limit, 1000))
    if company_id is not None:
        stmt = stmt.where(AuditLog.company_id == company_id)
    return [{"id": e.id, "at": e.created_at, "actor": e.actor, "action": e.action, "entity": e.entity,
             "entity_id": e.entity_id, "before": e.before, "after": e.after, "hash": e.hash[:12]}
            for e in db.scalars(stmt).all()]


@router.get("/verify")
def verify_chain(db: Session = Depends(get_db)):
    """Recomputes every hash. valid=false means someone edited the log directly in the database."""
    return audit.verify(db)
