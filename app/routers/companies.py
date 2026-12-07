from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import company_role, get_company, optional_user, require_user
from app.models import Company, Membership, Site, User
from app.schemas import CompanyIn, CompanyOut, SiteIn, SiteOut
from app.services import audit

router = APIRouter(prefix="/companies", tags=["1. Companies and sites"])


@router.post("", response_model=CompanyOut, status_code=201)
def create_company(body: CompanyIn, db: Session = Depends(get_db), user: User = Depends(require_user)):
    """Create a company. You become its admin and can then add colleagues with their roles."""
    company = Company(**body.model_dump())
    db.add(company)
    db.flush()
    db.add(Membership(user_id=user.id, company_id=company.id, role="admin"))
    audit.log(db, user.email, "create", "company", company.id, company.id, after=body.model_dump())
    db.commit()
    return company


@router.get("", response_model=list[CompanyOut])
def list_companies(db: Session = Depends(get_db), user: User | None = Depends(optional_user)):
    """The demo company plus the companies you belong to (platform admins see all)."""
    stmt = select(Company).order_by(Company.name)
    if user is None:
        stmt = stmt.where(Company.is_demo.is_(True))
    elif not user.is_admin:
        mine = select(Membership.company_id).where(Membership.user_id == user.id)
        stmt = stmt.where(Company.is_demo.is_(True) | Company.id.in_(mine))
    return db.scalars(stmt).all()


@router.get("/{company_id}", response_model=CompanyOut)
def read_company(company: Company = Depends(get_company)):
    return company


@router.post("/{company_id}/sites", response_model=SiteOut, status_code=201)
def add_site(body: SiteIn, company: Company = Depends(company_role("admin")), db: Session = Depends(get_db),
             user: User = Depends(require_user)):
    site = Site(company_id=company.id, **body.model_dump())
    db.add(site)
    db.flush()
    audit.log(db, user.email, "create", "site", site.id, company.id, after=body.model_dump())
    db.commit()
    return site


@router.get("/{company_id}/sites", response_model=list[SiteOut])
def list_sites(company: Company = Depends(get_company), db: Session = Depends(get_db)):
    return db.scalars(select(Site).where(Site.company_id == company.id)).all()
