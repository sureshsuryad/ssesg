"""Faster data input: Excel / CSV import and copy-from-last-year. Everything lands as a draft for approval."""
from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import company_role, get_company, require_user
from app.models import Company, Document, EvidenceFile, MetricValue, Site, User
from app.reference import metrics
from app.routers.data import upsert_values
from app.schemas import FY_PATTERN, ValueIn
from app.services import audit, documents, importer
from app.services.aggregate import previous_fy

router = APIRouter(prefix="/companies/{company_id}", tags=["2. Data entry and approvals"])


def _sites(db: Session, company_id: int) -> dict[str, int]:
    return {s.name: s.id for s in db.scalars(select(Site).where(Site.company_id == company_id).order_by(Site.name))}


def _existing(db: Session, company_id: int, fy: str) -> dict[tuple[str, int | None], MetricValue]:
    rows = db.scalars(select(MetricValue).where(MetricValue.company_id == company_id, MetricValue.fy == fy))
    return {(r.metric_code, r.site_id): r for r in rows}


@router.get("/import/template")
def import_template(fy: str = Query(pattern=FY_PATTERN), company: Company = Depends(get_company),
                    db: Session = Depends(get_db)):
    """Excel template with every metric, pre-filled with the values already entered for this year."""
    sites = _sites(db, company.id)
    names = {v: k for k, v in sites.items()}
    current = {(code, names.get(site_id, "") if site_id else ""): r.value
               for (code, site_id), r in _existing(db, company.id, fy).items()}
    data = importer.template_xlsx(metrics(), list(sites), fy, current)
    return Response(data, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": f'attachment; filename="esg-import-{fy}.xlsx"'})


@router.post("/import")
async def import_values(fy: str = Query(pattern=FY_PATTERN), dry_run: bool = True, file: UploadFile = File(...),
                        company: Company = Depends(company_role("data_entry")), db: Session = Depends(get_db),
                        user: User = Depends(require_user)):
    """Import values from the Excel template (or a CSV with the same columns).

    dry_run=true (default) only checks the file and returns a preview. dry_run=false saves every row as a
    draft, but only if there are no errors; the file is kept as evidence and linked to each value.
    """
    raw = await file.read()
    if len(raw) > documents.MAX_BYTES:
        raise HTTPException(413, "File too large (max 5 MB)")
    try:
        items, errors = importer.check(importer.read_rows(raw), metrics(), _sites(db, company.id))
    except importer.ImportError_ as e:
        raise HTTPException(422, str(e))

    existing = _existing(db, company.id, fy)
    preview = []
    for it in items:
        old = existing.get((it["metric_code"], it["site_id"]))
        if old is not None and old.status == "approved":
            if old.value == it["value"]:
                action = "unchanged"
            else:
                action = "locked"
                errors.append({"row": it["row"], "metric_code": it["metric_code"],
                               "error": "This value is approved and locked. Reject it first to change it"})
        elif old is None:
            action = "create"
        else:
            action = "unchanged" if old.value == it["value"] else "update"
        preview.append({**it, "action": action, "old_value": old.value if old else None,
                        "old_status": old.status if old else None})
    errors.sort(key=lambda e: e["row"])
    to_save = [p for p in preview if p["action"] in ("create", "update")]
    summary = {"fy": fy, "rows": preview, "errors": errors, "create": sum(p["action"] == "create" for p in preview),
               "update": sum(p["action"] == "update" for p in preview),
               "unchanged": sum(p["action"] == "unchanged" for p in preview), "saved": 0, "document_id": None}
    if dry_run:
        return summary
    if errors:
        raise HTTPException(422, {"message": f"{len(errors)} row(s) have errors. Fix them and upload again.",
                                  "errors": errors})
    if not to_save:
        raise HTTPException(422, "Nothing to save: every row is blank or unchanged.")

    doc = Document(company_id=company.id, filename=(file.filename or "import.xlsx")[:255], doc_type="import",
                   text=f"Import of {len(to_save)} values for {fy}", uploaded_by=user.email)
    db.add(doc)
    db.flush()
    is_xlsx = raw[:2] == b"PK"
    db.add(EvidenceFile(document_id=doc.id, company_id=company.id, sha256=documents.sha256(raw),
                        content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" if is_xlsx
                        else "text/csv", size_bytes=len(raw), text_source="none", data=raw))
    audit.log(db, user.email, "upload", "document", doc.id, company.id,
              after={"filename": doc.filename, "kind": "import", "rows": len(to_save)})
    upsert_values(db, company, fy, [ValueIn(metric_code=p["metric_code"], value=p["value"], site_id=p["site_id"],
                                            source_document_id=doc.id, note=p["note"]) for p in to_save],
                  user.email, method="import")
    db.commit()
    return {**summary, "saved": len(to_save), "document_id": doc.id}


class CopyPreviousIn(BaseModel):
    fy: str = Field(pattern=FY_PATTERN, examples=["FY2025-26"])


@router.post("/copy-previous-year")
def copy_previous_year(body: CopyPreviousIn, company: Company = Depends(company_role("data_entry")),
                       db: Session = Depends(get_db), user: User = Depends(require_user)):
    """Copy last year's APPROVED values into this year as drafts, only where this year has no value yet.

    Useful for numbers that rarely change (policies, headcount, sites). Each copy is marked and must be
    checked, edited if needed, and approved again - nothing is approved automatically.
    """
    source = previous_fy(body.fy)
    old = db.scalars(select(MetricValue).where(MetricValue.company_id == company.id, MetricValue.fy == source,
                                               MetricValue.status == "approved")).all()
    if not old:
        raise HTTPException(422, f"{source} has no approved values to copy.")
    existing = _existing(db, company.id, body.fy)
    todo = [r for r in old if (r.metric_code, r.site_id) not in existing and r.metric_code in metrics()]
    if todo:
        upsert_values(db, company, body.fy,
                      [ValueIn(metric_code=r.metric_code, value=r.value, site_id=r.site_id,
                               source_document_id=r.source_document_id,
                               note=f"Copied from {source}. Check and update before approving.") for r in todo],
                      user.email, method="copied")
        db.commit()
    return {"from_fy": source, "fy": body.fy, "copied": len(todo), "skipped_existing": len(old) - len(todo)}
