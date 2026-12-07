"""Value-chain module for BRSR Core: invite suppliers, collect answers through a token link, summarise."""
import secrets

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import company_role, get_company, require_user
from app.models import Company, Supplier, User
from app.schemas import SupplierIn, SupplierResponseIn
from app.services import audit

router = APIRouter(tags=["7. Suppliers (value chain)"])
# Public portal: suppliers answer through a secret link, no API key or account needed.
portal = APIRouter(tags=["7. Suppliers (value chain)"])


def _risk(s: Supplier) -> str:
    r = s.responses or {}
    if s.status != "responded":
        return "unknown"
    flags = sum([not r.get("has_ethics_policy"), not r.get("has_human_rights_policy"),
                 (r.get("renewable_share_pct") or 0) < 10])
    return "high" if flags >= 2 else "medium" if flags == 1 else "low"


@router.post("/companies/{company_id}/suppliers", status_code=201)
def invite_supplier(body: SupplierIn, company: Company = Depends(company_role("data_entry")), db: Session = Depends(get_db),
                    user: User = Depends(require_user)):
    s = Supplier(company_id=company.id, access_token=secrets.token_urlsafe(24), **body.model_dump())
    db.add(s)
    db.flush()
    audit.log(db, user.email, "invite", "supplier", s.id, company.id, after=body.model_dump())
    db.commit()
    return {"id": s.id, "name": s.name, "portal_token": s.access_token,
            "portal_page": f"/supplier/{s.access_token}", "portal_path": f"/supplier-portal/{s.access_token}",
            "message": "Send the website link /supplier/<token> to the supplier. They can answer without an account."}


@router.get("/companies/{company_id}/suppliers")
def list_suppliers(company: Company = Depends(get_company), db: Session = Depends(get_db)):
    rows = db.scalars(select(Supplier).where(Supplier.company_id == company.id)).all()
    return [{"id": s.id, "name": s.name, "category": s.category, "annual_spend_inr": s.annual_spend_inr,
             "is_msme": s.is_msme, "status": s.status, "risk": _risk(s), "responses": s.responses,
             "portal_token": s.access_token} for s in rows]


@router.get("/companies/{company_id}/suppliers/summary")
def supplier_summary(company: Company = Depends(get_company), db: Session = Depends(get_db)):
    """Value-chain KPIs: response rate, MSME sourcing share, supplier emissions, spend-weighted risk."""
    rows = db.scalars(select(Supplier).where(Supplier.company_id == company.id)).all()
    if not rows:
        return {"suppliers": 0}
    spend = sum(s.annual_spend_inr for s in rows) or 1
    responded = [s for s in rows if s.status == "responded"]
    return {
        "suppliers": len(rows),
        "response_rate_pct": round(len(responded) / len(rows) * 100, 1),
        "msme_spend_share_pct": round(sum(s.annual_spend_inr for s in rows if s.is_msme) / spend * 100, 1),
        "reported_supplier_emissions_tco2e": round(sum((s.responses.get("scope1_tco2e") or 0) +
                                                       (s.responses.get("scope2_tco2e") or 0) for s in responded), 1),
        "spend_share_high_risk_pct": round(sum(s.annual_spend_inr for s in rows if _risk(s) == "high") / spend * 100, 1),
        "spend_share_unknown_pct": round(sum(s.annual_spend_inr for s in rows if _risk(s) == "unknown") / spend * 100, 1),
    }


@portal.get("/supplier-portal/{token}")
def supplier_portal(token: str, db: Session = Depends(get_db)):
    s = db.scalars(select(Supplier).where(Supplier.access_token == token)).first()
    if s is None:
        raise HTTPException(404, "Invalid link")
    company = db.get(Company, s.company_id)
    return {"supplier": s.name, "requested_by": company.name, "status": s.status,
            "questions": list(SupplierResponseIn.model_fields)}


@portal.post("/supplier-portal/{token}")
def supplier_respond(token: str, body: SupplierResponseIn, db: Session = Depends(get_db)):
    s = db.scalars(select(Supplier).where(Supplier.access_token == token)).first()
    if s is None:
        raise HTTPException(404, "Invalid link")
    s.responses = body.model_dump(exclude_none=True)
    s.status = "responded"
    audit.log(db, f"supplier:{s.name}", "respond", "supplier", s.id, s.company_id, after=s.responses)
    db.commit()
    return {"message": "Thank you. Your response has been recorded."}
