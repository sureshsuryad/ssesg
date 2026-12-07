"""Turns stored MetricValue rows into one number per metric for a company and year.

Rule (Envizi-style roll-up): a company-level value wins; otherwise additive metrics
(energy, water, waste, people counts, money) are summed across sites and
non-additive ones (%, rates, ratios, yes/no) are averaged.
"""
from collections import defaultdict

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import MetricValue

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
