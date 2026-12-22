"""BRSR workbook (question by question, with owners and approval) and the assurance pack for auditors."""
import csv
import io
import json
import zipfile
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import company_role, get_company, require_user
from app.models import AuditLog, BrsrAnswer, Company, Document, EvidenceFile, Membership, MetricValue, User
from app.reference import brsr_structure, emission_factors, metrics
from app.schemas import FY_PATTERN
from app.services import aggregate, audit, brsr, emissions, provenance, scope3

router = APIRouter(prefix="/companies/{company_id}", tags=["5. Reports"])

TRANSITIONS = {"submit": ({"draft", "rejected"}, "submitted"),
               "approve": ({"submitted"}, "approved"),
               "reject": ({"submitted", "approved"}, "rejected")}
ACTION_ROLE = {"submit": "data_entry", "approve": "approver", "reject": "approver"}


class AnswerIn(BaseModel):
    fy: str = Field(pattern=FY_PATTERN)
    text: str = Field(max_length=20000)
    owner_email: str | None = None


class AnswerAction(BaseModel):
    fy: str = Field(pattern=FY_PATTERN)
    question_ids: list[str] = Field(min_length=1)
    comment: str | None = Field(default=None, max_length=1000)


class CopyIn(BaseModel):
    fy: str = Field(pattern=FY_PATTERN)


def _text_questions() -> dict[str, dict]:
    return {q["id"]: q for q in brsr_structure()["questions"] if q["kind"] == "text"}


def _answers(db: Session, company_id: int, fy: str) -> dict[str, BrsrAnswer]:
    rows = db.scalars(select(BrsrAnswer).where(BrsrAnswer.company_id == company_id, BrsrAnswer.fy == fy)).all()
    return {r.question_id: r for r in rows}


def _answer_out(db: Session, a: BrsrAnswer) -> dict:
    owner = db.get(User, a.owner_user_id) if a.owner_user_id else None
    return {"id": a.id, "text": a.text, "status": a.status, "owner": owner.email if owner else None,
            "copied_from": a.copied_from, "updated_by": a.updated_by}


def workbook(db: Session, company: Company, fy: str) -> dict:
    catalogue = metrics()
    rows = db.scalars(select(MetricValue).where(MetricValue.company_id == company.id, MetricValue.fy == fy)).all()
    rank = {"rejected": 0, "draft": 1, "submitted": 2, "approved": 3}
    statuses: dict[str, str] = {}
    for r in rows:
        if r.metric_code not in statuses or rank[r.status] < rank[statuses[r.metric_code]]:
            statuses[r.metric_code] = r.status
    values = aggregate.company_values(db, company.id, fy)
    s3_entries = aggregate.scope3_entries(db, company.id, fy)
    return {"fy": fy, **brsr.build(
        brsr_structure(), catalogue, values, statuses, emissions.calculate(values, emission_factors()),
        scope3.calculate(s3_entries), {k: _answer_out(db, a) for k, a in _answers(db, company.id, fy).items()},
        [e["status"] for e in s3_entries])}


@router.get("/brsr")
def get_workbook(fy: str = Query(pattern=FY_PATTERN), company: Company = Depends(get_company),
                 db: Session = Depends(get_db)):
    """Every BRSR question: answer, source (data, emissions, Scope 3 or written), state, BRSR Core attribute."""
    return workbook(db, company, fy)


@router.put("/brsr/{question_id}")
def save_answer(question_id: str, body: AnswerIn, company: Company = Depends(company_role("data_entry")),
                db: Session = Depends(get_db), user: User = Depends(require_user)):
    """Write or change a written answer (saved as draft). Numeric questions come from data and cannot be typed here."""
    if question_id not in _text_questions():
        raise HTTPException(422, f"{question_id} is not a written question. Numbers come from Data entry.")
    row = _answers(db, company.id, body.fy).get(question_id)
    if row and row.status == "approved":
        raise HTTPException(409, "This answer is approved and locked. Send it back first to change it.")
    owner_id = row.owner_user_id if row else None
    if body.owner_email:
        owner = db.scalars(select(User).where(User.email == body.owner_email.strip().lower())).first()
        member = owner and db.scalars(select(Membership).where(Membership.user_id == owner.id,
                                                               Membership.company_id == company.id)).first()
        if not member:
            raise HTTPException(422, f"{body.owner_email} is not in this company's team")
        owner_id = owner.id
    before = _answer_out(db, row) if row else None
    row = row or BrsrAnswer(company_id=company.id, fy=body.fy, question_id=question_id)
    row.text, row.status, row.owner_user_id, row.updated_by = body.text, "draft", owner_id, user.email
    if before and before["text"] != body.text:
        row.copied_from = None  # edited: no longer a plain copy of last year
    db.add(row)
    db.flush()
    audit.log(db, user.email, "update" if before else "create", "brsr_answer", row.id, company.id,
              before=before, after={"question": question_id, "fy": body.fy, "text": body.text[:500],
                                    "owner_user_id": owner_id})
    db.commit()
    return _answer_out(db, row)


@router.post("/brsr/answers/{action}")
def change_answers(action: str, body: AnswerAction, company: Company = Depends(company_role("data_entry")),
                   db: Session = Depends(get_db), user: User = Depends(require_user)):
    """submit | approve | reject written answers. The last person to write an answer cannot approve it."""
    if action not in TRANSITIONS:
        raise HTTPException(404, "Action must be submit, approve or reject")
    company_role(ACTION_ROLE[action])(company.id, db, user)
    answers = _answers(db, company.id, body.fy)
    allowed, new = TRANSITIONS[action]
    rows = []
    for qid in body.question_ids:
        a = answers.get(qid)
        if a is None or not a.text.strip():
            raise HTTPException(404, f"{qid} has no written answer for {body.fy}")
        if a.status not in allowed:
            raise HTTPException(409, f"{qid} is '{a.status}' and cannot be {action}ed")
        if action == "approve" and a.updated_by == user.email:
            raise HTTPException(403, f"{qid}: the person who wrote the answer cannot approve it (four-eyes rule)")
        rows.append(a)
    for a in rows:
        before = a.status
        a.status = new
        audit.log(db, user.email, action, "brsr_answer", a.id, company.id, before={"status": before},
                  after={"status": new, "comment": body.comment})
    db.commit()
    return [_answer_out(db, a) for a in rows]


@router.post("/brsr/copy-previous")
def copy_previous(body: CopyIn, company: Company = Depends(company_role("data_entry")),
                  db: Session = Depends(get_db), user: User = Depends(require_user)):
    """Copy last year's APPROVED written answers into this year as drafts (only where this year has none)."""
    prev = aggregate.previous_fy(body.fy)
    old = {k: a for k, a in _answers(db, company.id, prev).items() if a.status == "approved"}
    now = _answers(db, company.id, body.fy)
    copied = []
    for qid, a in old.items():
        if qid in now or qid not in _text_questions():
            continue
        row = BrsrAnswer(company_id=company.id, fy=body.fy, question_id=qid, text=a.text, status="draft",
                         owner_user_id=a.owner_user_id, copied_from=prev, updated_by=user.email)
        db.add(row)
        db.flush()
        audit.log(db, user.email, "create", "brsr_answer", row.id, company.id,
                  after={"question": qid, "fy": body.fy, "copied_from": prev})
        copied.append(qid)
    db.commit()
    msg = (f"Copied {len(copied)} approved answers from {prev} as drafts. Read and update each before sending it "
           "for approval.") if copied else f"{prev} has no approved written answers to copy."
    return {"copied": copied, "message": msg}


# ---- Assurance pack ------------------------------------------------------------------------

def _csv(rows: list[dict], fields: list[str]) -> str:
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=fields, extrasaction="ignore")
    w.writeheader()
    w.writerows(rows)
    return buf.getvalue()


@router.get("/assurance-pack")
def assurance_pack(fy: str = Query(pattern=FY_PATTERN), company: Company = Depends(get_company),
                   db: Session = Depends(get_db), user: User = Depends(require_user)):
    """ZIP for an assurance provider or BRSR Core assessor: values with evidence level and file fingerprints,
    the BRSR workbook, the company's audit trail with hashes, the chain check, and the evidence files."""
    catalogue = metrics()
    ev = provenance.summarise(aggregate.evidence_rows(db, company.id, fy), catalogue)
    rows = db.scalars(select(MetricValue).where(MetricValue.company_id == company.id, MetricValue.fy == fy)
                      .order_by(MetricValue.metric_code)).all()
    level = {v["id"]: v["level"] for v in ev["values"]}
    doc_ids = {r.source_document_id for r in rows if r.source_document_id}
    docs = {d.id: d for d in db.scalars(select(Document).where(Document.id.in_(doc_ids)))} if doc_ids else {}
    files = {f.document_id: f for f in db.scalars(select(EvidenceFile).where(EvidenceFile.document_id.in_(doc_ids)))} \
        if doc_ids else {}
    value_rows = []
    for r in rows:
        d, f = docs.get(r.source_document_id), files.get(r.source_document_id)
        value_rows.append({"id": r.id, "metric_code": r.metric_code, "metric": catalogue.get(r.metric_code, {}).get("label"),
                           "site_id": r.site_id, "value": r.value, "unit": r.unit, "status": r.status,
                           "entry_method": r.entry_method, "evidence_level": level.get(r.id),
                           "document_id": r.source_document_id, "document": d.filename if d else None,
                           "document_sha256": f.sha256 if f else None, "entered_or_changed_by": r.updated_by,
                           "updated_at": r.updated_at.isoformat() if r.updated_at else None, "note": r.note})
    wb = workbook(db, company, fy)
    brsr_rows = [{"ref": q["ref"], "question": q["text"], "core_attribute": q["core"], "source": q["source"],
                  "state": q["state"],
                  "answer": (q.get("answer") or {}).get("text") if q["kind"] == "text" else "; ".join(
                      f"{v['label']}: {v['value'] if v['value'] is not None else 'not reported'} {v['unit']}"
                      for v in q.get("values", []))}
                 for s in wb["sections"] for q in s["questions"]]
    trail = db.scalars(select(AuditLog).where(AuditLog.company_id == company.id).order_by(AuditLog.id)).all()
    trail_rows = [{"id": e.id, "at": e.created_at, "actor": e.actor, "action": e.action, "entity": e.entity,
                   "entity_id": e.entity_id, "before": json.dumps(e.before, default=str),
                   "after": json.dumps(e.after, default=str), "prev_hash": e.prev_hash, "hash": e.hash}
                  for e in trail]
    check = audit.verify(db)
    made = datetime.now(timezone.utc).isoformat(timespec="seconds")
    readme = "\n".join([
        f"Assurance pack - {company.name} - {fy}",
        f"Made {made} by {user.email} from ESG Compass.",
        "",
        "values.csv        every value with status, how it was entered, evidence level and the SHA-256 of its document",
        "brsr_workbook.csv every BRSR question with its answer, source and state",
        "audit_trail.csv   every change for this company; each row's hash chains to the previous one",
        "audit_check.json  result of re-computing the whole hash chain when this pack was made",
        "evidence/         the original files behind the values (named <document id>_<file name>)",
        "",
        f"Evidence: {ev['evidence_coverage_pct']}% of values backed by a document; "
        f"{ev['verified_pct']}% verified (document + approved).",
        f"BRSR workbook: {wb['answered_pct']}% answered, {wb['approved_pct']}% approved.",
        "Numbers are only those entered and approved by the company; nothing in this pack is estimated by the software.",
    ])
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("README.txt", readme)
        z.writestr("values.csv", _csv(value_rows, list(value_rows[0]) if value_rows else ["id"]))
        z.writestr("brsr_workbook.csv", _csv(brsr_rows, ["ref", "question", "core_attribute", "source", "state", "answer"]))
        z.writestr("audit_trail.csv", _csv(trail_rows, ["id", "at", "actor", "action", "entity", "entity_id",
                                                        "before", "after", "prev_hash", "hash"]))
        z.writestr("audit_check.json", json.dumps(check, indent=2, default=str))
        for doc_id, f in files.items():
            name = docs[doc_id].filename.replace("/", "_").replace("\\", "_")[:120]
            z.writestr(f"evidence/{doc_id}_{name}", f.data)
    audit.log(db, user.email, "export", "assurance_pack", fy, company.id,
              after={"fy": fy, "values": len(value_rows), "evidence_files": len(files)})
    db.commit()
    safe = "".join(ch if ch.isalnum() else "_" for ch in company.name)[:40]
    return Response(buf.getvalue(), media_type="application/zip",
                    headers={"Content-Disposition": f'attachment; filename="assurance-pack-{safe}-{fy}.zip"'})
