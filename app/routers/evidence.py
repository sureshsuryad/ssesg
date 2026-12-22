"""Evidence quality: what backs each number, and attaching a bill to a value that has none."""
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import company_role, get_company, require_user
from app.models import Company, Document, MetricValue, User
from app.reference import metrics
from app.schemas import FY_PATTERN, ValueOut
from app.services import aggregate, audit, provenance

router = APIRouter(prefix="/companies/{company_id}", tags=["6. AI agents and evidence"])


def summary(db: Session, company_id: int, fy: str, approved_only: bool = False) -> dict:
    rows = aggregate.evidence_rows(db, company_id, fy)
    if approved_only:
        rows = [r for r in rows if r["status"] == "approved"]
    return {"fy": fy, **provenance.summarise(rows, metrics())}


@router.get("/evidence-quality")
def evidence_quality(fy: str = Query(pattern=FY_PATTERN), company: Company = Depends(get_company),
                     db: Session = Depends(get_db)):
    """What backs each number this year: verified, backed by a document, typed with no document, or an estimate.

    `to_improve` lists the values with no evidence, those that feed the emissions calculation first.
    """
    return summary(db, company.id, fy)


class EvidenceLinkIn(BaseModel):
    document_id: int | None


@router.put("/values/{value_id}/evidence", response_model=ValueOut)
def link_evidence(value_id: int, body: EvidenceLinkIn, company: Company = Depends(company_role("data_entry")),
                  db: Session = Depends(get_db), user: User = Depends(require_user)):
    """Attach an uploaded bill or register to a value (or detach it with document_id = null).

    The number itself does not change. Evidence can be added to an approved value, but not removed from it.
    """
    row = db.get(MetricValue, value_id)
    if row is None or row.company_id != company.id:
        raise HTTPException(404, "Value not found")
    if body.document_id is None:
        if row.status == "approved":
            raise HTTPException(409, "This value is approved; its evidence cannot be removed. Reject it first.")
    else:
        doc = db.get(Document, body.document_id)
        if doc is None or doc.company_id != company.id:
            raise HTTPException(404, "Document not found")
        if doc.doc_type == "import":
            raise HTTPException(422, "An import spreadsheet is not evidence. Attach the bill, invoice or register.")
    before = row.source_document_id
    row.source_document_id = body.document_id
    audit.log(db, user.email, "link_evidence", "metric_value", row.id, company.id,
              before={"source_document_id": before}, after={"source_document_id": body.document_id})
    db.commit()
    return row
