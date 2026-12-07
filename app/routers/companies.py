from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import current_user, get_company
from app.models import Company, Site
from app.schemas import CompanyIn, CompanyOut, SiteIn, SiteOut
from app.services import audit

router = APIRouter(prefix="/companies", tags=["1. Companies and sites"])


@router.post("", response_model=CompanyOut, status_code=201)
def create_company(body: CompanyIn, db: Session = Depends(get_db), user: str = Depends(current_user)):
    company = Company(**body.model_dump())
    db.add(company)
    db.flush()
    audit.log(db, user, "create", "company", company.id, company.id, after=body.model_dump())
    db.commit()
    return company


@router.get("", response_model=list[CompanyOut])
def list_companies(db: Session = Depends(get_db)):
    return db.scalars(select(Company).order_by(Company.name)).all()


@router.get("/{company_id}", response_model=CompanyOut)
def read_company(company: Company = Depends(get_company)):
    return company


@router.post("/{company_id}/sites", response_model=SiteOut, status_code=201)
def add_site(body: SiteIn, company: Company = Depends(get_company), db: Session = Depends(get_db),
             user: str = Depends(current_user)):
    site = Site(company_id=company.id, **body.model_dump())
    db.add(site)
    db.flush()
    audit.log(db, user, "create", "site", site.id, company.id, after=body.model_dump())
    db.commit()
    return site


@router.get("/{company_id}/sites", response_model=list[SiteOut])
def list_sites(company: Company = Depends(get_company), db: Session = Depends(get_db)):
    return db.scalars(select(Site).where(Site.company_id == company.id)).all()
