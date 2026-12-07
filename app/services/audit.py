"""Tamper-evident audit trail: each entry stores the hash of the previous one."""
import hashlib
import json
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AuditLog

GENESIS = "0" * 64


def _digest(prev_hash: str, payload: dict) -> str:
    body = json.dumps(payload, sort_keys=True, default=str)
    return hashlib.sha256((prev_hash + body).encode()).hexdigest()


def _payload(e: AuditLog) -> dict:
    return {"company_id": e.company_id, "actor": e.actor, "action": e.action, "entity": e.entity,
            "entity_id": e.entity_id, "before": e.before, "after": e.after, "created_at": e.created_at}


def log(db: Session, actor: str, action: str, entity: str, entity_id, company_id=None, before=None, after=None) -> AuditLog:
    db.flush()  # make sure earlier pending entries are visible so the chain links correctly
    last = db.scalars(select(AuditLog).order_by(AuditLog.id.desc()).limit(1)).first()
    prev_hash = last.hash if last else GENESIS
    entry = AuditLog(company_id=company_id, actor=actor, action=action, entity=entity, entity_id=str(entity_id),
                     before=before, after=after, created_at=datetime.now(timezone.utc).isoformat(), prev_hash=prev_hash, hash="")
    entry.hash = _digest(prev_hash, _payload(entry))
    db.add(entry)
    db.flush()
    return entry


def verify(db: Session) -> dict:
    prev = GENESIS
    entries = db.scalars(select(AuditLog).order_by(AuditLog.id)).all()
    for e in entries:
        if e.prev_hash != prev or e.hash != _digest(prev, _payload(e)):
            return {"valid": False, "entries_checked": len(entries), "broken_at_id": e.id}
        prev = e.hash
    return {"valid": True, "entries_checked": len(entries), "broken_at_id": None}
