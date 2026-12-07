from fastapi import Depends, Header, HTTPException
from sqlalchemy.orm import Session

from app import config
from app.database import get_db
from app.models import Company


def require_api_key(x_api_key: str | None = Header(default=None)):
    """When API_KEY is set in the environment, every request must carry it.

    In READ_ONLY mode (public demo) the key is not needed: every change is
    refused anyway, and the demo data is shown publicly on the website.
    """
    if config.READ_ONLY:
        return
    if config.API_KEY and x_api_key != config.API_KEY:
        raise HTTPException(status_code=401, detail="Missing or invalid X-API-Key")


def current_user(x_user: str | None = Header(default=None)) -> str:
    """Who is acting, for the audit trail. Replace with real login (JWT) before production."""
    return x_user or "anonymous"


def get_company(company_id: int, db: Session = Depends(get_db)) -> Company:
    company = db.get(Company, company_id)
    if company is None:
        raise HTTPException(status_code=404, detail="Company not found")
    return company
