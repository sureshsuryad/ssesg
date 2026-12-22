"""Request dependencies: API key, the signed-in user and per-company access.

Access rules
- Every request needs a signed-in user (Authorization: Bearer <token>), except /health,
  sign-up, sign-in and the supplier portal (which uses the supplier's own link).
- A company is visible only to its members and to platform admins. To anyone else it
  looks exactly like a missing company (404).
- Changing company data needs a high enough role (viewer < data_entry < approver < admin).
  Platform admins count as admin everywhere.
- ESG consulting firms: a firm's partners act as admin and its consultants as approver in
  every client company the firm manages (firm_clients). A company role, if higher, wins.
- Settings (emission factors, sector weights and benchmarks, scenarios) are shared by every
  company, so only platform admins may change them.
"""
from fastapi import Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import config
from app.database import get_db
from app.models import Company, FirmClient, FirmMember, Membership, User
from app.services.auth import ROLE_RANK, read_token


def require_api_key(x_api_key: str | None = Header(default=None)):
    """When API_KEY is set in the environment, every request must carry it."""
    if config.API_KEY and x_api_key != config.API_KEY:
        raise HTTPException(status_code=401, detail="Missing or invalid X-API-Key")


def optional_user(authorization: str | None = Header(default=None), db: Session = Depends(get_db)) -> User | None:
    """The signed-in user from 'Authorization: Bearer <token>', or None when no token is sent.

    A token that is present but invalid or expired is an error, so the website can ask
    the person to sign in again.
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


def require_platform_admin(user: User = Depends(require_user)) -> User:
    if not user.is_admin:
        raise HTTPException(403, "Only the platform admin can change Settings. Ask them to enter these values.")
    return user


def role_of(db: Session, user: User | None, company: Company) -> str | None:
    """The user's role in this company: admin for platform admins, None for non-members."""
    if user is None:
        return None
    if user.is_admin:
        return "admin"
    own = db.scalars(select(Membership.role).where(Membership.user_id == user.id,
                                                   Membership.company_id == company.id)).first()
    firm = db.scalars(select(FirmMember.role).join(FirmClient, FirmClient.firm_id == FirmMember.firm_id)
                      .where(FirmMember.user_id == user.id, FirmClient.company_id == company.id)).first()
    via_firm = FIRM_ROLE_IN_CLIENT.get(firm) if firm else None
    roles = [r for r in (own, via_firm) if r]
    return max(roles, key=lambda r: ROLE_RANK[r]) if roles else None


FIRM_ROLE_IN_CLIENT = {"partner": "admin", "consultant": "approver"}


def firm_company_ids(user: User):
    """Subquery: ids of the client companies run by the user's firm."""
    return (select(FirmClient.company_id).join(FirmMember, FirmMember.firm_id == FirmClient.firm_id)
            .where(FirmMember.user_id == user.id))


def _load(db: Session, company_id: int) -> Company:
    company = db.get(Company, company_id)
    if company is None:
        raise HTTPException(status_code=404, detail="Company not found")
    return company


def company_role(minimum: str):
    """Dependency: the company, if the signed-in user's role there is at least `minimum`."""
    def dependency(company_id: int, db: Session = Depends(get_db), user: User = Depends(require_user)) -> Company:
        company = _load(db, company_id)
        role = role_of(db, user, company)
        if role is None:
            raise HTTPException(status_code=404, detail="Company not found")
        if ROLE_RANK[role] < ROLE_RANK[minimum]:
            raise HTTPException(403, f"Your role here is '{role}'. This needs '{minimum}' or higher.")
        return company
    return dependency


# Any member (viewer or higher) may read the company's data.
get_company = company_role("viewer")
