"""Turns stored MetricValue rows into one number per metric for a company and year.

Roll-up rule: a company-level value wins; otherwise additive metrics
(energy, water, waste, people counts, money) are summed across sites and
non-additive ones (%, rates, ratios, yes/no) are averaged.
"""
from collections import defaultdict

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Document, MetricValue

ADDITIVE_UNITS = {"kWh", "litre", "kg", "m3", "tonne", "kL", "INR", "count"}


def company_values(db: Session, company_id: int, fy: str, approved_only: bool = False) -> dict[str, float]:
    stmt = select(MetricValue).where(MetricValue.company_id == company_id, MetricValue.fy == fy)
    rows = db.scalars(stmt).all()
    allowed = {"approved"} if approved_only else {"draft", "submitted", "approved"}

    company_level: dict[str, float] = {}
    site_level: dict[str, list[tuple[float, str]]] = defaultdict(list)
    for r in rows:
        if r.status not in allowed:
            continue
        if r.site_id is None:
            company_level[r.metric_code] = r.value
        else:
            site_level[r.metric_code].append((r.value, r.unit))

    result = dict(company_level)
    for code, items in site_level.items():
        if code in result:
            continue
        unit = items[0][1]
        values = [v for v, _ in items]
        result[code] = sum(values) if unit in ADDITIVE_UNITS else sum(values) / len(values)
    return result


def available_years(db: Session, company_id: int) -> list[str]:
    stmt = select(MetricValue.fy).where(MetricValue.company_id == company_id).distinct()
    return sorted(db.scalars(stmt).all())


def previous_fy(fy: str) -> str:
    """FY2025-26 -> FY2024-25"""
    start = int(fy[2:6]) - 1
    return f"FY{start}-{str(start + 1)[-2:]}"


def scope3_entry_dict(e) -> dict:
    return {"id": e.id, "fy": e.fy, "category": e.category, "method": e.method, "description": e.description,
            "quantity": e.quantity, "unit": e.unit, "factor_key": e.factor_key, "supplier_id": e.supplier_id,
            "source_document_id": e.source_document_id, "note": e.note, "status": e.status,
            "updated_by": e.updated_by}


def scope3_entries(db: Session, company_id: int, fy: str, approved_only: bool = False) -> list[dict]:
    """The company's Scope 3 entries for a year (only approved ones when approved_only)."""
    from app.models import Scope3Entry

    stmt = select(Scope3Entry).where(Scope3Entry.company_id == company_id, Scope3Entry.fy == fy)
    if approved_only:
        stmt = stmt.where(Scope3Entry.status == "approved")
    return [scope3_entry_dict(e) for e in db.scalars(stmt.order_by(Scope3Entry.category, Scope3Entry.id)).all()]


def evidence_rows(db: Session, company_id: int, fy: str) -> list[dict]:
    rows = db.scalars(select(MetricValue).where(MetricValue.company_id == company_id, MetricValue.fy == fy)
                      .order_by(MetricValue.metric_code)).all()
    doc_ids = {r.source_document_id for r in rows if r.source_document_id}
    docs = {d.id: d for d in db.scalars(select(Document).where(Document.id.in_(doc_ids)))} if doc_ids else {}
    """Values of one year with whether each is backed by a real evidence document (not an import file)."""
    out = []
    for r in rows:
        doc = docs.get(r.source_document_id)
        out.append({"id": r.id, "metric_code": r.metric_code, "site_id": r.site_id, "value": r.value,
                    "status": r.status, "entry_method": r.entry_method,
                    "source_document_id": r.source_document_id,
                    "document": doc.filename if doc else None,
                    "has_evidence": bool(doc and doc.company_id == company_id and doc.doc_type != "import")})
    return out
