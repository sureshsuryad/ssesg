"""AI endpoints. AI suggests; people approve. Nothing the AI produces is saved as approved data."""
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import company_role, get_company, require_user
from app.models import Company, Document, User
from app.routers.data import upsert_values
from app.schemas import ClaimIn, CopilotIn, DocumentTextIn, DraftIn, ExtractApplyIn, ValueOut
from app.services import ai, audit, context

router = APIRouter(prefix="/companies/{company_id}", tags=["6. AI agents and evidence"])


@router.get("/ai/status")
def ai_status(company: Company = Depends(get_company)):
    return {"mode": "claude" if ai.ai_enabled() else "offline",
            "agents": ["copilot", "extract", "draft", "check-claim"],
            "draft_sections": list(ai.SECTIONS)}


@router.post("/documents", status_code=201)
def add_document_text(body: DocumentTextIn, company: Company = Depends(company_role("data_entry")), db: Session = Depends(get_db),
                      user: User = Depends(require_user)):
    """Store evidence as text (paste a bill, invoice or register). Values can then link to it."""
    doc = Document(company_id=company.id, filename=body.filename, doc_type=body.doc_type, text=body.text,
                   uploaded_by=user.email)
    db.add(doc)
    db.flush()
    audit.log(db, user.email, "upload", "document", doc.id, company.id, after={"filename": body.filename})
    db.commit()
    return {"id": doc.id, "filename": doc.filename}


@router.post("/documents/upload", status_code=201)
async def upload_document(file: UploadFile = File(...), doc_type: str = "other",
                          company: Company = Depends(company_role("data_entry")),
                          db: Session = Depends(get_db), user: User = Depends(require_user)):
    """Upload a .txt or .csv file as evidence. (Add PDF/image OCR in version 2.)"""
    raw = await file.read()
    if len(raw) > 5_000_000:
        raise HTTPException(413, "File too large (max 5 MB)")
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        raise HTTPException(415, "Only text files (.txt, .csv) are supported in this version")
    doc = Document(company_id=company.id, filename=file.filename or "upload.txt", doc_type=doc_type, text=text,
                   uploaded_by=user.email)
    db.add(doc)
    db.flush()
    audit.log(db, user.email, "upload", "document", doc.id, company.id, after={"filename": doc.filename})
    db.commit()
    return {"id": doc.id, "filename": doc.filename}


@router.post("/documents/{document_id}/extract")
def extract_from_document(document_id: int, company: Company = Depends(company_role("data_entry")), db: Session = Depends(get_db)):
    """Data agent: read the document and PROPOSE metric values with evidence. Nothing is saved yet."""
    doc = db.get(Document, document_id)
    if doc is None or doc.company_id != company.id:
        raise HTTPException(404, "Document not found")
    result = ai.extract(doc.text)
    return {"document_id": doc.id, **result,
            "next_step": "Review the items, then POST them to /documents/{id}/apply to save as draft values."}


@router.post("/documents/{document_id}/apply", response_model=list[ValueOut])
def apply_extracted(document_id: int, body: ExtractApplyIn, company: Company = Depends(company_role("data_entry")),
                    db: Session = Depends(get_db), user: User = Depends(require_user)):
    """Save reviewed AI suggestions as DRAFT values linked to the source document."""
    doc = db.get(Document, document_id)
    if doc is None or doc.company_id != company.id:
        raise HTTPException(404, "Document not found")
    items = [i.model_copy(update={"source_document_id": doc.id, "site_id": i.site_id or body.site_id})
             for i in body.items]
    saved = upsert_values(db, company, body.fy, items, user.email, method="ai_extracted")
    db.commit()
    return saved


@router.post("/ai/copilot")
def copilot(body: CopilotIn, company: Company = Depends(get_company), db: Session = Depends(get_db)):
    """Ask questions about this company's ESG data in plain English."""
    return ai.copilot(body.question, context.build(db, company, body.fy))


@router.post("/ai/draft")
def draft(body: DraftIn, company: Company = Depends(get_company), db: Session = Depends(get_db)):
    """Disclosure agent: draft a report section from the data. A person must review it."""
    try:
        return ai.draft(body.section, context.build(db, company, body.fy), body.tone)
    except ValueError as e:
        raise HTTPException(422, str(e))


@router.post("/ai/check-claim")
def check_claim(body: ClaimIn, company: Company = Depends(get_company), db: Session = Depends(get_db)):
    """Greenwashing guard: test a public claim against the data before it is published."""
    return ai.check_claim(body.claim, context.build(db, company, body.fy))
