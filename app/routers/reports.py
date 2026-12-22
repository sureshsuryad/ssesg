import re

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_company
from app.models import Company, Site
from app.routers.evidence import summary as evidence_summary
from app.services import aggregate, reports, scenarios, scope3

router = APIRouter(prefix="/companies/{company_id}/reports", tags=["5. Reports (Word)"])
DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def _file(content: bytes, name: str) -> Response:
    return Response(content, media_type=DOCX, headers={"Content-Disposition": f'attachment; filename="{name}"'})


def _slug(s: str) -> str:
    return re.sub(r"[^A-Za-z0-9]+", "-", s).strip("-")


def _values(db, company, fy, approved_only):
    values = aggregate.company_values(db, company.id, fy, approved_only)
    if not values:
        raise HTTPException(404, f"No {'approved ' if approved_only else ''}data for {fy}")
    return values


@router.get("/brsr")
def brsr_report(fy: str, approved_only: bool = False, company: Company = Depends(get_company),
                db: Session = Depends(get_db)):
    values = _values(db, company, fy, approved_only)
    s3 = scope3.calculate(aggregate.scope3_entries(db, company.id, fy, approved_only))
    # The evidence table covers the same values as the report (approved only, when asked)
    ev = evidence_summary(db, company.id, fy, approved_only)
    return _file(reports.brsr(company.name, fy, values, s3=s3, ev=ev), f"BRSR-draft-{_slug(company.name)}-{fy}.docx")


@router.get("/gri")
def gri_report(fy: str, approved_only: bool = False, company: Company = Depends(get_company),
               db: Session = Depends(get_db)):
    values = _values(db, company, fy, approved_only)
    s3 = scope3.calculate(aggregate.scope3_entries(db, company.id, fy, approved_only))
    return _file(reports.gri_index(company.name, fy, values, s3=s3), f"GRI-index-{_slug(company.name)}-{fy}.docx")


@router.get("/tcfd")
def tcfd_report(fy: str, approved_only: bool = False, annual_reduction_pct: float = 0,
                company: Company = Depends(get_company), db: Session = Depends(get_db)):
    values = _values(db, company, fy, approved_only)
    hazards = [s.hazards or [] for s in db.scalars(select(Site).where(Site.company_id == company.id)).all()]
    try:
        sc = scenarios.run(values, fy, annual_reduction_pct, None, hazards)
    except scenarios.ScenarioError:
        sc = None  # report still builds; the strategy section says scenarios are not set up
    return _file(reports.tcfd(company.name, fy, values, sc, company.sector), f"TCFD-{_slug(company.name)}-{fy}.docx")
