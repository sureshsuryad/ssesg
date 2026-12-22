"""AI endpoints. AI suggests; people approve. Nothing the AI produces is saved as approved data."""
from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import company_role, get_company, require_user
from app.models import Company, Document, EvidenceFile, User
from app.routers.data import upsert_values
from app.schemas import ClaimIn, CopilotIn, DocumentTextIn, DraftIn, ExtractApplyIn, ValueOut
from app.services import ai, audit, context, documents, grounding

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
    """Upload a bill or register as evidence: PDF, photo (PNG / JPEG / WEBP), or text / CSV. Max 5 MB.

    The original file is kept with its SHA-256 fingerprint. Text PDFs are read directly; scanned PDFs and
    photos are read by the AI when AI mode is on (otherwise the file is still kept and values are entered
    by hand). The same file uploaded twice is not stored twice.
    """
    raw = await file.read()
    digest = documents.sha256(raw)
    dup = db.scalars(select(EvidenceFile).where(EvidenceFile.company_id == company.id,
                                                EvidenceFile.sha256 == digest)).first()
    if dup is not None:
        doc = db.get(Document, dup.document_id)
        return _doc_out(doc, dup, duplicate=True)
    try:
        info = documents.read(raw, ai.ai_enabled(), ai.transcribe)
    except documents.UnsupportedFile as e:
        raise HTTPException(413 if "too large" in str(e) else 415, str(e))
    except Exception as e:  # the AI service failed: keep going without text
        info = {"content_type": documents.sniff(raw), "text": "", "text_source": "none", "needs_ai": True,
                "error": f"The AI could not read this file ({type(e).__name__}). Enter the values by hand."}
    doc = Document(company_id=company.id, filename=(file.filename or "upload")[:255], doc_type=doc_type,
                   text=info["text"], uploaded_by=user.email)
    db.add(doc)
    db.flush()
    ev = EvidenceFile(document_id=doc.id, company_id=company.id, sha256=digest, content_type=info["content_type"],
                      size_bytes=len(raw), text_source=info["text_source"], data=raw)
    db.add(ev)
    audit.log(db, user.email, "upload", "document", doc.id, company.id,
              after={"filename": doc.filename, "sha256": digest, "text_source": info["text_source"]})
    db.commit()
    return _doc_out(doc, ev, error=info.get("error"))


def _doc_out(doc: Document, ev: EvidenceFile | None, duplicate: bool = False, error: str | None = None) -> dict:
    needs_ai = bool(ev and ev.text_source == "none")
    out = {"id": doc.id, "filename": doc.filename, "doc_type": doc.doc_type, "uploaded_by": doc.uploaded_by,
           "created_at": doc.created_at, "text_chars": len(doc.text or ""), "duplicate": duplicate,
           "sha256": ev.sha256 if ev else None, "content_type": ev.content_type if ev else "text/plain",
           "size_bytes": ev.size_bytes if ev else len((doc.text or "").encode()),
           "text_source": ev.text_source if ev else "pasted", "has_file": ev is not None, "message": error}
    if needs_ai and not error:
        out["message"] = ("This file is a scan or photo. It is kept as evidence, but reading it needs AI mode. "
                          "Enter the values by hand and link them to this document.")
    return out


@router.get("/documents")
def list_documents(company: Company = Depends(get_company), db: Session = Depends(get_db)):
    """Every evidence document of this company, newest first, with its fingerprint."""
    docs = db.scalars(select(Document).where(Document.company_id == company.id).order_by(Document.id.desc())).all()
    files = {e.document_id: e for e in db.scalars(select(EvidenceFile).where(EvidenceFile.company_id == company.id))}
    return [_doc_out(d, files.get(d.id)) for d in docs]


@router.get("/documents/{document_id}/file")
def download_evidence(document_id: int, company: Company = Depends(get_company), db: Session = Depends(get_db)):
    """Download the original file exactly as uploaded. The X-SHA256 header lets anyone check it is unchanged."""
    doc = db.get(Document, document_id)
    if doc is None or doc.company_id != company.id:
        raise HTTPException(404, "Document not found")
    ev = db.scalars(select(EvidenceFile).where(EvidenceFile.document_id == doc.id)).first()
    if ev is None:
        return Response(doc.text.encode(), media_type="text/plain; charset=utf-8",
                        headers={"Content-Disposition": f'attachment; filename="{_safe(doc.filename)}.txt"'})
    return Response(ev.data, media_type=ev.content_type,
                    headers={"Content-Disposition": f'attachment; filename="{_safe(doc.filename)}"',
                             "X-SHA256": ev.sha256})


def _safe(name: str) -> str:
    return "".join(c if c.isalnum() or c in "._- " else "_" for c in name)[:120] or "evidence"


@router.post("/documents/{document_id}/extract")
def extract_from_document(document_id: int, company: Company = Depends(company_role("data_entry")), db: Session = Depends(get_db)):
    """Data agent: read the document and PROPOSE metric values with evidence. Nothing is saved yet.

    Every proposed value is checked against the document: the quoted text must be in it and the number
    must be in the quote. Values that fail are marked grounded=false with a warning.
    """
    doc = db.get(Document, document_id)
    if doc is None or doc.company_id != company.id:
        raise HTTPException(404, "Document not found")
    if not (doc.text or "").strip():
        raise HTTPException(422, "This document has no readable text (a scan or photo without AI mode). "
                                 "Enter the values by hand and link them to it.")
    result = ai.extract(doc.text)
    items = grounding.ground(result.get("items", []), doc.text)
    return {"document_id": doc.id, **result, "items": items,
            "grounded": sum(1 for i in items if i["grounded"]), "not_grounded": sum(1 for i in items if not i["grounded"]),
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
