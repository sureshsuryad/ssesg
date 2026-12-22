"""Insights: SDG view, double materiality assessment and product carbon footprints."""
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import company_role, get_company, require_user
from app.models import Company, MaterialityTopic, Product, ProductMaterial, User
from app.reference import emission_factors, materiality_topics, metrics, scope3_factors, sdg_map
from app.schemas import FY_PATTERN
from app.services import aggregate, audit, emissions, insights

router = APIRouter(prefix="/companies/{company_id}", tags=["3. Analytics"])
THRESHOLD = "threshold"


class TopicScore(BaseModel):
    topic_key: str
    impact: int = Field(ge=1, le=5)
    financial: int = Field(ge=1, le=5)
    rationale: str | None = Field(default=None, max_length=2000)


class MaterialityIn(BaseModel):
    fy: str = Field(pattern=FY_PATTERN)
    threshold: int | None = Field(default=None, ge=1, le=5)
    topics: list[TopicScore] = Field(default_factory=list, max_length=50)


class ProductIn(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    unit: str = Field(min_length=1, max_length=40)
    fy: str = Field(pattern=FY_PATTERN)
    annual_output: float = Field(gt=0)
    allocation_pct: float = Field(ge=0, le=100)


class MaterialIn(BaseModel):
    description: str = Field(min_length=1, max_length=200)
    factor_key: str = Field(min_length=1, max_length=60)
    quantity_per_unit: float = Field(gt=0)


@router.get("/sdg")
def sdg(fy: str = Query(pattern=FY_PATTERN), company: Company = Depends(get_company), db: Session = Depends(get_db)):
    """Which UN SDGs the reported metrics relate to (indicative mapping, not a claim of contribution)."""
    values = aggregate.company_values(db, company.id, fy)
    return {"fy": fy, "note": sdg_map()["_note"], "goals": insights.sdg_view(sdg_map(), metrics(), values)}


def _scores(db: Session, company_id: int, fy: str) -> dict[str, MaterialityTopic]:
    rows = db.scalars(select(MaterialityTopic).where(MaterialityTopic.company_id == company_id,
                                                     MaterialityTopic.fy == fy)).all()
    return {r.topic_key: r for r in rows}


def _materiality(db: Session, company_id: int, fy: str) -> dict:
    rows = _scores(db, company_id, fy)
    th = rows.pop(THRESHOLD, None)
    scores = {k: {"impact": r.impact, "financial": r.financial, "rationale": r.rationale} for k, r in rows.items()}
    return {"fy": fy, **insights.materiality(materiality_topics(), scores, th.impact if th else None)}


@router.get("/materiality")
def get_materiality(fy: str = Query(pattern=FY_PATTERN), company: Company = Depends(get_company),
                    db: Session = Depends(get_db)):
    """The year's double materiality assessment: scores, threshold and the material topics."""
    return _materiality(db, company.id, fy)


@router.put("/materiality")
def save_materiality(body: MaterialityIn, company: Company = Depends(company_role("admin")),
                     db: Session = Depends(get_db), user: User = Depends(require_user)):
    """Admins save the threshold and topic scores (1-5 on impact and on financial effect)."""
    known = materiality_topics()
    unknown = [t.topic_key for t in body.topics if t.topic_key not in known]
    if unknown:
        raise HTTPException(422, f"Unknown topic(s): {', '.join(unknown)}")
    existing = _scores(db, company.id, body.fy)
    items = [(t.topic_key, t.impact, t.financial, t.rationale) for t in body.topics]
    if body.threshold is not None:
        items.append((THRESHOLD, body.threshold, body.threshold, None))
    for key, impact, financial, rationale in items:
        row = existing.get(key)
        before = {"impact": row.impact, "financial": row.financial} if row else None
        row = row or MaterialityTopic(company_id=company.id, fy=body.fy, topic_key=key)
        row.impact, row.financial, row.rationale, row.updated_by = impact, financial, rationale, user.email
        db.add(row)
        db.flush()
        audit.log(db, user.email, "update" if before else "create", "materiality", f"{body.fy}:{key}", company.id,
                  before=before, after={"impact": impact, "financial": financial})
    db.commit()
    return _materiality(db, company.id, body.fy)


def _product(db: Session, company: Company, product_id: int) -> Product:
    p = db.get(Product, product_id)
    if p is None or p.company_id != company.id:
        raise HTTPException(404, "Product not found")
    return p


def _footprint(db: Session, company: Company, p: Product) -> dict:
    mats = db.scalars(select(ProductMaterial).where(ProductMaterial.product_id == p.id)
                      .order_by(ProductMaterial.id)).all()
    s12 = emissions.calculate(aggregate.company_values(db, company.id, p.fy), emission_factors())
    fp = insights.product_footprint(
        {"id": p.id, "unit": p.unit, "annual_output": p.annual_output, "allocation_pct": p.allocation_pct},
        [{"id": m.id, "description": m.description, "factor_key": m.factor_key,
          "quantity_per_unit": m.quantity_per_unit} for m in mats],
        scope3_factors(), s12["total_tco2e"], s12["complete"])
    return {"id": p.id, "name": p.name, "unit": p.unit, "fy": p.fy, "annual_output": p.annual_output,
            "allocation_pct": p.allocation_pct, "footprint": fp}


@router.get("/products")
def list_products(company: Company = Depends(get_company), db: Session = Depends(get_db)):
    """Products with their cradle-to-gate footprint per declared unit."""
    rows = db.scalars(select(Product).where(Product.company_id == company.id).order_by(Product.id)).all()
    return {"products": [_footprint(db, company, p) for p in rows],
            "factors": [{"key": k, "label": f.get("label", k), "unit": f.get("unit"), "method": f.get("method")}
                        for k, f in scope3_factors().items()]}


@router.post("/products", status_code=201)
def add_product(body: ProductIn, company: Company = Depends(company_role("data_entry")), db: Session = Depends(get_db),
                user: User = Depends(require_user)):
    p = Product(company_id=company.id, updated_by=user.email, **body.model_dump())
    db.add(p)
    db.flush()
    audit.log(db, user.email, "create", "product", p.id, company.id, after=body.model_dump())
    db.commit()
    return _footprint(db, company, p)


@router.post("/products/{product_id}/materials", status_code=201)
def add_material(product_id: int, body: MaterialIn, company: Company = Depends(company_role("data_entry")),
                 db: Session = Depends(get_db), user: User = Depends(require_user)):
    p = _product(db, company, product_id)
    if body.factor_key not in scope3_factors():
        raise HTTPException(422, f"No Scope 3 factor '{body.factor_key}' in Settings. Ask the platform admin to add it.")
    m = ProductMaterial(product_id=p.id, **body.model_dump())
    db.add(m)
    db.flush()
    audit.log(db, user.email, "create", "product_material", m.id, company.id, after={"product": p.id, **body.model_dump()})
    db.commit()
    return _footprint(db, company, p)


@router.delete("/products/{product_id}", status_code=204)
def delete_product(product_id: int, company: Company = Depends(company_role("admin")), db: Session = Depends(get_db),
                   user: User = Depends(require_user)):
    p = _product(db, company, product_id)
    for m in db.scalars(select(ProductMaterial).where(ProductMaterial.product_id == p.id)).all():
        db.delete(m)
    audit.log(db, user.email, "delete", "product", p.id, company.id, before={"name": p.name})
    db.delete(p)
    db.commit()
