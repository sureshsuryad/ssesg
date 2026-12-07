"""Sign-up, sign-in and company members (who may do what)."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import config
from app.database import get_db
from app.deps import company_role, get_company, optional_user, require_user, role_of
from app.models import Company, Membership, User
from app.schemas import LoginIn, MemberIn, RegisterIn, RoleIn
from app.services import audit
from app.services.auth import create_token, hash_password, limiter, verify_password

router = APIRouter(tags=["0. Sign-in and members"])


def _norm(email: str) -> str:
    return email.strip().lower()


def user_out(db: Session, user: User) -> dict:
    rows = db.execute(select(Company.id, Company.name, Membership.role)
                      .join(Membership, Membership.company_id == Company.id)
                      .where(Membership.user_id == user.id).order_by(Company.name)).all()
    return {"id": user.id, "email": user.email, "name": user.name, "is_admin": user.is_admin,
            "companies": [{"id": cid, "name": name, "role": role} for cid, name, role in rows]}


def _session(db: Session, user: User) -> dict:
    return {"access_token": create_token(user.id), "token_type": "bearer", "user": user_out(db, user)}


@router.post("/auth/register", status_code=201)
def register(body: RegisterIn, db: Session = Depends(get_db)):
    """Create an account. Then create your company with POST /companies (you become its admin)."""
    if not config.ALLOW_SIGNUP:
        raise HTTPException(403, "Sign-up is closed. Ask your company admin to add you.")
    email = _norm(body.email)
    if db.scalars(select(User.id).where(User.email == email)).first() is not None:
        raise HTTPException(409, "An account with this email already exists. Sign in instead.")
    user = User(email=email, name=body.name.strip(), password_hash=hash_password(body.password))
    db.add(user)
    db.flush()
    audit.log(db, email, "register", "user", user.id, None, after={"email": email})
    db.commit()
    return _session(db, user)


@router.post("/auth/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    email = _norm(body.email)
    if limiter.blocked(email):
        raise HTTPException(429, "Too many wrong passwords. Wait 15 minutes and try again.")
    user = db.scalars(select(User).where(User.email == email)).first()
    if user is None or not verify_password(body.password, user.password_hash):
        limiter.fail(email)
        raise HTTPException(401, "Wrong email or password")
    limiter.reset(email)
    return _session(db, user)


@router.get("/auth/me")
def me(user: User = Depends(require_user), db: Session = Depends(get_db)):
    return user_out(db, user)


@router.get("/companies/{company_id}/my-role")
def my_role(company: Company = Depends(get_company), user: User | None = Depends(optional_user),
            db: Session = Depends(get_db)):
    """The caller's role here (null for visitors looking at the demo company)."""
    return {"company_id": company.id, "role": role_of(db, user, company), "is_demo": company.is_demo}


@router.get("/companies/{company_id}/members")
def list_members(company: Company = Depends(company_role("viewer")), db: Session = Depends(get_db)):
    rows = db.execute(select(User, Membership.role).join(Membership, Membership.user_id == User.id)
                      .where(Membership.company_id == company.id).order_by(User.name)).all()
    return [{"user_id": u.id, "email": u.email, "name": u.name, "role": role} for u, role in rows]


@router.post("/companies/{company_id}/members", status_code=201)
def add_member(body: MemberIn, company: Company = Depends(company_role("admin")), db: Session = Depends(get_db),
               actor: User = Depends(require_user)):
    """Add a person to this company. If they have no account yet, give name and a first password."""
    email = _norm(body.email)
    user = db.scalars(select(User).where(User.email == email)).first()
    created = False
    if user is None:
        if not body.password or not body.name:
            raise HTTPException(422, "This person has no account yet. Give their name and a first password "
                                     "(at least 8 characters) and share it with them.")
        user = User(email=email, name=body.name.strip(), password_hash=hash_password(body.password))
        db.add(user)
        db.flush()
        created = True
    exists = db.scalars(select(Membership).where(Membership.user_id == user.id,
                                                 Membership.company_id == company.id)).first()
    if exists:
        raise HTTPException(409, f"{email} is already a member (role: {exists.role})")
    db.add(Membership(user_id=user.id, company_id=company.id, role=body.role))
    audit.log(db, actor.email, "add_member", "membership", user.id, company.id,
              after={"email": email, "role": body.role, "new_account": created})
    db.commit()
    return {"user_id": user.id, "email": email, "name": user.name, "role": body.role, "new_account": created}


def _membership(db: Session, company: Company, user_id: int) -> Membership:
    m = db.scalars(select(Membership).where(Membership.user_id == user_id,
                                            Membership.company_id == company.id)).first()
    if m is None:
        raise HTTPException(404, "Not a member of this company")
    return m


def _admins_left(db: Session, company: Company, without: int) -> int:
    return db.scalar(select(func.count()).select_from(Membership).where(
        Membership.company_id == company.id, Membership.role == "admin", Membership.user_id != without)) or 0


@router.put("/companies/{company_id}/members/{user_id}")
def change_role(user_id: int, body: RoleIn, company: Company = Depends(company_role("admin")),
                db: Session = Depends(get_db), actor: User = Depends(require_user)):
    m = _membership(db, company, user_id)
    if m.role == "admin" and body.role != "admin" and _admins_left(db, company, user_id) == 0:
        raise HTTPException(409, "A company needs at least one admin")
    before = m.role
    m.role = body.role
    audit.log(db, actor.email, "change_role", "membership", user_id, company.id,
              before={"role": before}, after={"role": body.role})
    db.commit()
    return {"user_id": user_id, "role": body.role}


@router.delete("/companies/{company_id}/members/{user_id}", status_code=204)
def remove_member(user_id: int, company: Company = Depends(company_role("admin")), db: Session = Depends(get_db),
                  actor: User = Depends(require_user)):
    m = _membership(db, company, user_id)
    if m.role == "admin" and _admins_left(db, company, user_id) == 0:
        raise HTTPException(409, "A company needs at least one admin")
    db.delete(m)
    audit.log(db, actor.email, "remove_member", "membership", user_id, company.id, before={"role": m.role})
    db.commit()
