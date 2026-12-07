"""Builds the single computed view of a company-year that every feature reuses."""
from sqlalchemy.orm import Session

from app.models import Company
from app.reference import emission_factors, sectors
from app.services import aggregate, emissions, frameworks, quality, scoring


def build(db: Session, company: Company, fy: str, approved_only: bool = False) -> dict:
    values = aggregate.company_values(db, company.id, fy, approved_only)
    prev_fy = aggregate.previous_fy(fy)
    prev_values = aggregate.company_values(db, company.id, prev_fy, approved_only)
    factors = emission_factors()
    sector_cfg = sectors().get(company.sector)
    return {
        "company": company.name,
        "sector": company.sector,
        "fy": fy,
        "values": values,
        "emissions": emissions.calculate(values, factors),
        "previous_fy": prev_fy if prev_values else None,
        "previous_emissions": emissions.calculate(prev_values, factors) if prev_values else None,
        "score": scoring.score(values, company.sector, sector_cfg or {}, factors),
        "quality": quality.check(values, prev_values or None, factors),
        "frameworks": frameworks.coverage(values),
    }
