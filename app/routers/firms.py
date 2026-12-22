"""ESG consulting firms: the firm's team, its client companies and one portfolio board across them."""
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import require_user, role_of
from app.models import Company, Firm, FirmClient, FirmMember, Membership, MetricValue, User
from app.schemas import EMAIL_PATTERN, FY_PATTERN, ROLE_PATTERN, CompanyIn
from app.services import audit, portfolio
from app.services.auth import hash_password

router = APIRouter(prefix="/firms", tags=["0b. Consulting firms"])
FIRM_ROLES = r"^(partner|consultant)$"
SERVICE_PATTERN = "^(" + "|".join(portfolio.SERVICES) + ")$"


class FirmIn(BaseModel):
    name: str = Field(min_length=2, max_length=200)


class FirmMemberIn(BaseModel):
    email: str = Field(min_length=5, max_length=200, pattern=EMAIL_PATTERN)
    role: str = Field(pattern=FIRM_ROLES)
    name: str | None = Field(default=None, max_length=200)
    password: str | None = Field(default=None, min_length=8, max_length=200)


class EngagementIn(BaseModel):
    service: str = Field(default="brsr", pattern=SERVICE_PATTERN)
    deadline: date | None = None
    lead_email: str | None = Field(default=None, max_length=200)


class ClientIn(CompanyIn, EngagementIn):
    contact_email: str | None = Field(default=None, max_length=200, pattern=EMAIL_PATTERN)
    contact_name: str | None = Field(default=None, max_length=200)
    contact_password: str | None = Field(default=None, min_length=8, max_length=200)
    contact_role: str = Field(default="data_entry", pattern=ROLE_PATTERN)


class LinkIn(EngagementIn):
    company_id: int


def _norm(email: str) -> str:
    return email.strip().lower()


def _my_membership(db: Session, user: User) -> FirmMember | None:
    return db.scalars(select(FirmMember).where(FirmMember.user_id == user.id)).first()


def _firm(db: Session, firm_id: int, user: User, partner: bool = False) -> Firm:
    m = _my_membership(db, user)
    if m is None or m.firm_id != firm_id:
        raise HTTPException(404, "Firm not found")
    if partner and m.role != "partner":
        raise HTTPException(403, "Only a partner of the firm can do this.")
    return db.get(Firm, firm_id)


def _user_by_email(db: Session, email: str | None) -> User | None:
    return db.scalars(select(User).where(User.email == _norm(email))).first() if email else None


def _get_or_create_user(db: Session, email: str, name: str | None, password: str | None) -> tuple[User, bool]:
    user = _user_by_email(db, email)
    if user:
        return user, False
    if not name or not password:
        raise HTTPException(422, f"{email} has no account yet. Give their name and a first password "
                                 "(at least 8 characters) and share it with them.")
    user = User(email=_norm(email), name=name.strip(), password_hash=hash_password(password))
    db.add(user)
    db.flush()
    return user, True


def _lead_id(db: Session, firm_id: int, email: str | None) -> int | None:
    if not email:
        return None
    u = _user_by_email(db, email)
    if u is None or db.scalars(select(FirmMember).where(FirmMember.firm_id == firm_id,
                                                        FirmMember.user_id == u.id)).first() is None:
        raise HTTPException(422, f"The lead must be someone in your firm ({email} is not).")
    return u.id


def _team(db: Session, firm_id: int) -> list[dict]:
    rows = db.execute(select(User, FirmMember.role).join(FirmMember, FirmMember.user_id == User.id)
                      .where(FirmMember.firm_id == firm_id).order_by(User.name)).all()
    return [{"user_id": u.id, "email": u.email, "name": u.name, "role": r} for u, r in rows]


@router.post("", status_code=201)
def create_firm(body: FirmIn, db: Session = Depends(get_db), user: User = Depends(require_user)):
    """Start your consulting firm. You become its first partner."""
    if _my_membership(db, user):
        raise HTTPException(409, "You already belong to a firm.")
    firm = Firm(name=body.name.strip())
    db.add(firm)
    db.flush()
    db.add(FirmMember(firm_id=firm.id, user_id=user.id, role="partner"))
    audit.log(db, user.email, "create", "firm", firm.id, None, after={"name": firm.name})
    db.commit()
    return mine(db, user)


@router.get("/mine")
def mine(db: Session = Depends(get_db), user: User = Depends(require_user)):
    """Your firm, your role in it and its team; firm is null if you are not in one."""
    m = _my_membership(db, user)
    if m is None:
        return {"firm": None, "role": None, "team": [], "services": portfolio.SERVICES}
    firm = db.get(Firm, m.firm_id)
    return {"firm": {"id": firm.id, "name": firm.name}, "role": m.role, "team": _team(db, firm.id),
            "services": portfolio.SERVICES}


@router.post("/{firm_id}/members", status_code=201)
def add_firm_member(firm_id: int, body: FirmMemberIn, db: Session = Depends(get_db), actor: User = Depends(require_user)):
    """Partners add consultants (approver in every client) or partners (admin in every client)."""
    _firm(db, firm_id, actor, partner=True)
    user, created = _get_or_create_user(db, body.email, body.name, body.password)
    if _my_membership(db, user):
        raise HTTPException(409, f"{user.email} already belongs to a firm.")
    db.add(FirmMember(firm_id=firm_id, user_id=user.id, role=body.role))
    audit.log(db, actor.email, "add_member", "firm_member", user.id, None,
              after={"firm": firm_id, "email": user.email, "role": body.role, "new_account": created})
    db.commit()
    return {"user_id": user.id, "email": user.email, "name": user.name, "role": body.role, "new_account": created}


@router.delete("/{firm_id}/members/{user_id}", status_code=204)
def remove_firm_member(firm_id: int, user_id: int, db: Session = Depends(get_db), actor: User = Depends(require_user)):
    _firm(db, firm_id, actor, partner=True)
    m = db.scalars(select(FirmMember).where(FirmMember.firm_id == firm_id, FirmMember.user_id == user_id)).first()
    if m is None:
        raise HTTPException(404, "Not in this firm")
    if m.role == "partner" and len([t for t in _team(db, firm_id) if t["role"] == "partner"]) == 1:
        raise HTTPException(409, "A firm needs at least one partner")
    audit.log(db, actor.email, "remove_member", "firm_member", user_id, None, before={"firm": firm_id, "role": m.role})
    db.delete(m)
    db.commit()


@router.post("/{firm_id}/clients", status_code=201)
def add_client(firm_id: int, body: ClientIn, db: Session = Depends(get_db), actor: User = Depends(require_user)):
    """Onboard a new client: creates the company, links it to the firm and, optionally, adds the client's contact."""
    _firm(db, firm_id, actor, partner=True)
    lead = _lead_id(db, firm_id, body.lead_email)
    company = Company(**CompanyIn(**body.model_dump(include=set(CompanyIn.model_fields))).model_dump())
    db.add(company)
    db.flush()
    db.add(FirmClient(firm_id=firm_id, company_id=company.id, service=body.service, deadline=body.deadline,
                      lead_user_id=lead))
    audit.log(db, actor.email, "create", "company", company.id, company.id,
              after={"name": company.name, "firm": firm_id, "service": body.service})
    contact = None
    if body.contact_email:
        user, created = _get_or_create_user(db, body.contact_email, body.contact_name, body.contact_password)
        db.add(Membership(user_id=user.id, company_id=company.id, role=body.contact_role))
        audit.log(db, actor.email, "add_member", "membership", user.id, company.id,
                  after={"email": user.email, "role": body.contact_role, "new_account": created})
        contact = {"email": user.email, "role": body.contact_role, "new_account": created}
    db.commit()
    return {"company_id": company.id, "name": company.name, "contact": contact}


@router.post("/{firm_id}/clients/link", status_code=201)
def link_client(firm_id: int, body: LinkIn, db: Session = Depends(get_db), actor: User = Depends(require_user)):
    """Bring a company you already admin into the firm's portfolio."""
    _firm(db, firm_id, actor, partner=True)
    company = db.get(Company, body.company_id)
    if company is None or role_of(db, actor, company) != "admin":
        raise HTTPException(404, "Company not found, or you are not its admin")
    if db.scalars(select(FirmClient).where(FirmClient.company_id == company.id)).first():
        raise HTTPException(409, "This company is already managed by a firm.")
    db.add(FirmClient(firm_id=firm_id, company_id=company.id, service=body.service, deadline=body.deadline,
                      lead_user_id=_lead_id(db, firm_id, body.lead_email)))
    audit.log(db, actor.email, "link", "firm_client", company.id, company.id, after={"firm": firm_id})
    db.commit()
    return {"company_id": company.id, "name": company.name}


def _client(db: Session, firm_id: int, company_id: int) -> FirmClient:
    fc = db.scalars(select(FirmClient).where(FirmClient.firm_id == firm_id, FirmClient.company_id == company_id)).first()
    if fc is None:
        raise HTTPException(404, "Not a client of this firm")
    return fc


@router.put("/{firm_id}/clients/{company_id}")
def update_engagement(firm_id: int, company_id: int, body: EngagementIn, db: Session = Depends(get_db),
                      actor: User = Depends(require_user)):
    """Partners set what the firm does for the client, the deadline and the lead consultant."""
    _firm(db, firm_id, actor, partner=True)
    fc = _client(db, firm_id, company_id)
    before = {"service": fc.service, "deadline": fc.deadline.isoformat() if fc.deadline else None}
    fc.service, fc.deadline, fc.lead_user_id = body.service, body.deadline, _lead_id(db, firm_id, body.lead_email)
    audit.log(db, actor.email, "update", "firm_client", company_id, company_id, before=before,
              after={"service": body.service, "deadline": body.deadline.isoformat() if body.deadline else None})
    db.commit()
    return {"company_id": company_id, "service": fc.service, "deadline": fc.deadline}


@router.get("/{firm_id}/portfolio")
def firm_portfolio(firm_id: int, fy: str = Query(pattern=FY_PATTERN), db: Session = Depends(get_db),
                   user: User = Depends(require_user)):
    """Every client on one board, most urgent first: health against the deadline, progress and what blocks it."""
    from app.routers.home import journey_for
    from app.routers.monthly import open_tasks
    firm = _firm(db, firm_id, user)
    today = date.today()
    team = {t["user_id"]: t["name"] for t in _team(db, firm_id)}
    rows = []
    for fc, company in db.execute(select(FirmClient, Company).join(Company, Company.id == FirmClient.company_id)
                                  .where(FirmClient.firm_id == firm_id)).all():
        j = journey_for(db, company, fy, user.email, role_of(db, user, company) or "viewer")
        waiting = sum(w["count"] for w in j["waiting"] if w["key"] == "approvals")
        overdue = sum(t["state"] == "overdue" for t in open_tasks(db, company, fy, today))
        n_values = db.query(MetricValue).filter(MetricValue.company_id == company.id, MetricValue.fy == fy).count()
        rows.append({
            "company_id": company.id, "name": company.name, "sector": company.sector,
            "service": fc.service, "service_label": portfolio.SERVICES.get(fc.service, fc.service),
            "deadline": fc.deadline.isoformat() if fc.deadline else None,
            "lead": team.get(fc.lead_user_id) if fc.lead_user_id else None,
            "steps": {k: {"done": v["done"], "pct": v.get("pct")} for k, v in j["steps"].items()},
            "waiting_approval": waiting, "overdue_tasks": overdue, "required_missing": j["required_missing"],
            "evidence_pct": j["evidence_pct"],
            "values": n_values,
            "health": portfolio.health(deadline=fc.deadline, today=today, ready=j["steps"]["report"]["done"],
                                       required_missing=j["required_missing"], waiting_approval=waiting,
                                       overdue_tasks=overdue, started=n_values > 0),
        })
    rows = portfolio.sort_rows(rows)
    return {"firm": {"id": firm.id, "name": firm.name}, "fy": fy, "today": today.isoformat(),
            "summary": portfolio.summary(rows), "clients": rows}
