"""Request dependencies: API key, the signed-in user and per-company access.

Access rules
- Anyone may read the demo company (Company.is_demo). Other companies are visible only
  to their members and to platform admins.
- Changing anything needs a signed-in member with a high enough role
  (viewer < data_entry < approver < admin). Platform admins count as admin everywhere.
"""
from fastapi import Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import config
from app.database import get_db
from app.models import Company, Membership, User
from app.services.auth import ROLE_RANK, read_token


def require_api_key(x_api_key: str | None = Header(default=None)):
    """When API_KEY is set in the environment, every request must carry it.

    In READ_ONLY mode the key is not needed: every change is refused anyway.
    """
    if config.READ_ONLY:
        return
    if config.API_KEY and x_api_key != config.API_KEY:
        raise HTTPException(status_code=401, detail="Missing or invalid X-API-Key")


def optional_user(authorization: str | None = Header(default=None), db: Session = Depends(get_db)) -> User | None:
    """The signed-in user from 'Authorization: Bearer <token>', or None for a visitor.

    A token that is present but invalid or expired is an error, so the website can ask
    the person to sign in again instead of silently showing less.
    """
    if not authorization:
        return None
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise HTTPException(401, "Sign in again (bad Authorization header)")
    user_id = read_token(token.strip())
    user = db.get(User, user_id) if user_id is not None else None
    if user is None:
        raise HTTPException(401, "Your sign-in has expired. Please sign in again.")
    return user


def require_user(user: User | None = Depends(optional_user)) -> User:
    if user is None:
        raise HTTPException(401, "Please sign in first")
    return user


def role_of(db: Session, user: User | None, company: Company) -> str | None:
    """The user's role in this company: admin for platform admins, None for non-members."""
    if user is None:
        return None
    if user.is_admin:
        return "admin"
    return db.scalars(select(Membership.role).where(Membership.user_id == user.id,
                                                    Membership.company_id == company.id)).first()


def _load(db: Session, company_id: int) -> Company:
    company = db.get(Company, company_id)
    if company is None:
        raise HTTPException(status_code=404, detail="Company not found")
    return company


def get_company(company_id: int, db: Session = Depends(get_db),
                user: User | None = Depends(optional_user)) -> Company:
    """A company the caller may read. Others look exactly like a missing company (404)."""
    company = _load(db, company_id)
    if not company.is_demo and role_of(db, user, company) is None:
        raise HTTPException(status_code=404, detail="Company not found")
    return company


def company_role(minimum: str):
    """Dependency: the company, if the signed-in user's role there is at least `minimum`."""
    def dependency(company_id: int, db: Session = Depends(get_db), user: User = Depends(require_user)) -> Company:
        company = _load(db, company_id)
        role = role_of(db, user, company)
        if role is None:
            if company.is_demo:
                raise HTTPException(403, "This is the shared demo company. Sign in with a demo account "
                                         "to change it, or create your own company.")
            raise HTTPException(status_code=404, detail="Company not found")
        if ROLE_RANK[role] < ROLE_RANK[minimum]:
            raise HTTPException(403, f"Your role here is '{role}'. This needs '{minimum}' or higher.")
        return company
    return dependency
