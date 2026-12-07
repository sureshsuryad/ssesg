"""Settings: every reference number the calculations use is entered here by the user.

Nothing is pre-filled. Until a value is entered, the calculations that need it say so
instead of guessing.
"""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import require_platform_admin
from app.models import Setting, User
from app.reference import factor_metrics, kpis
from app.services import audit

router = APIRouter(prefix="/settings", tags=["0. Settings (your reference values)"])
HAZARDS = {"flood", "heat", "water_stress", "cyclone"}


class FactorIn(BaseModel):
    metric_code: str
    value: float = Field(ge=0, description="kg CO2e per unit of the metric (e.g. per litre, per kWh)")
    source: str = Field(min_length=3, description="Where the value comes from, e.g. 'CEA CO2 Baseline Database v20'")
    year: int = Field(ge=2000, le=2100)


class Benchmark(BaseModel):
    worst: float
    best: float
    weight: float = Field(gt=0)

    @model_validator(mode="after")
    def distinct(self):
        if self.worst == self.best:
            raise ValueError("worst and best must be different")
        return self


class Weights(BaseModel):
    E: float = Field(ge=0, le=1)
    S: float = Field(ge=0, le=1)
    G: float = Field(ge=0, le=1)

    @model_validator(mode="after")
    def sums_to_one(self):
        if abs(self.E + self.S + self.G - 1) > 0.001:
            raise ValueError("E + S + G weights must add up to 1 (for example 0.45, 0.30, 0.25)")
        return self


class SectorIn(BaseModel):
    weights: Weights
    benchmarks: dict[str, Benchmark]

    @field_validator("benchmarks")
    @classmethod
    def known_kpis(cls, v):
        unknown = set(v) - set(kpis())
        if unknown:
            raise ValueError(f"Unknown KPIs {sorted(unknown)}. See GET /settings/kpis")
        return v


class ScenarioIn(BaseModel):
    label: str = Field(min_length=3)
    source: str = Field(min_length=3, description="Where the inputs come from")
    carbon_price_inr_per_t: dict[str, float] = Field(description="Year -> INR per tCO2e, e.g. {'2030': 11000}")
    grid_factor_change_pct: dict[str, float] = Field(description="Year -> % change of the grid factor vs today, e.g. {'2030': -30}")
    physical_risk_pct_revenue: dict[str, float] = Field(description="Year -> physical risk cost as % of revenue")
    hazard_uplift_pct: dict[str, float] = Field(default_factory=dict, description="Hazard -> extra % per site with it")

    @model_validator(mode="after")
    def check_years(self):
        years = set(self.carbon_price_inr_per_t)
        if not years:
            raise ValueError("Enter at least one year")
        for y in years:
            if not (y.isdigit() and 2020 <= int(y) <= 2100):
                raise ValueError(f"Bad year '{y}'")
        for name in ("grid_factor_change_pct", "physical_risk_pct_revenue"):
            if set(getattr(self, name)) != years:
                raise ValueError(f"{name} must have the same years as carbon_price_inr_per_t")
        if any(v < 0 for v in self.carbon_price_inr_per_t.values()):
            raise ValueError("Carbon prices cannot be negative")
        bad = set(self.hazard_uplift_pct) - HAZARDS
        if bad:
            raise ValueError(f"Unknown hazards {sorted(bad)}. Allowed: {sorted(HAZARDS)}")
        return self


def _load(db: Session, key: str) -> Setting:
    row = db.get(Setting, key)
    if row is None:
        row = Setting(key=key, value={})
        db.add(row)
    return row


@router.get("")
def all_settings(db: Session = Depends(get_db)):
    return {k: (db.get(Setting, k).value if db.get(Setting, k) else {}) for k in ("emission_factors", "sectors", "scenarios")}


@router.get("/kpis")
def kpi_definitions():
    """The 16 KPIs you set worst / best / weight for, per sector."""
    return kpis()


@router.get("/factor-metrics")
def factor_metric_list():
    """Activity metrics that need an emission factor (kg CO2e per unit)."""
    return [{"metric_code": c, "label": m["label"], "unit": m["unit"], "scope": m["emission_scope"],
             "factor_unit": f"kgCO2e/{m['unit']}"} for c, m in factor_metrics().items()]


@router.put("/emission-factors")
def set_emission_factors(body: list[FactorIn], db: Session = Depends(get_db), user: User = Depends(require_platform_admin)):
    allowed = factor_metrics()
    row = _load(db, "emission_factors")
    value = dict(row.value or {})
    for f in body:
        if f.metric_code not in allowed:
            raise HTTPException(422, f"{f.metric_code} does not take an emission factor. See GET /settings/factor-metrics")
        value[f.metric_code] = {"scope": allowed[f.metric_code]["emission_scope"], "value": f.value,
                                "unit": f"kgCO2e/{allowed[f.metric_code]['unit']}", "source": f.source, "year": f.year}
        before = (row.value or {}).get(f.metric_code)
        audit.log(db, user.email, "update", "setting:emission_factor", f.metric_code, None, before=before, after=value[f.metric_code])
    row.value = value
    row.updated_by = user.email
    db.commit()
    return value


@router.delete("/emission-factors/{metric_code}")
def delete_emission_factor(metric_code: str, db: Session = Depends(get_db), user: User = Depends(require_platform_admin)):
    row = _load(db, "emission_factors")
    value = dict(row.value or {})
    if metric_code not in value:
        raise HTTPException(404, "No factor for that metric")
    before = value.pop(metric_code)
    row.value = value
    audit.log(db, user.email, "delete", "setting:emission_factor", metric_code, None, before=before)
    db.commit()
    return value


@router.put("/sectors/{sector}")
def set_sector(sector: str, body: SectorIn, db: Session = Depends(get_db), user: User = Depends(require_platform_admin)):
    """Pillar weights and KPI benchmarks for one sector (e.g. 'manufacturing')."""
    sector = sector.strip().lower()
    row = _load(db, "sectors")
    value = dict(row.value or {})
    before = value.get(sector)
    value[sector] = body.model_dump()
    row.value = value
    row.updated_by = user.email
    audit.log(db, user.email, "update", "setting:sector", sector, None, before=before, after=value[sector])
    db.commit()
    return value[sector]


@router.put("/scenarios/{key}")
def set_scenario(key: str, body: ScenarioIn, db: Session = Depends(get_db), user: User = Depends(require_platform_admin)):
    key = key.strip().lower().replace(" ", "_")
    row = _load(db, "scenarios")
    value = dict(row.value or {})
    before = value.get(key)
    value[key] = body.model_dump()
    row.value = value
    row.updated_by = user.email
    audit.log(db, user.email, "update", "setting:scenario", key, None, before=before, after=value[key])
    db.commit()
    return value[key]


@router.delete("/scenarios/{key}")
def delete_scenario(key: str, db: Session = Depends(get_db), user: User = Depends(require_platform_admin)):
    row = _load(db, "scenarios")
    value = dict(row.value or {})
    if key not in value:
        raise HTTPException(404, "No such scenario")
    before = value.pop(key)
    row.value = value
    audit.log(db, user.email, "delete", "setting:scenario", key, None, before=before)
    db.commit()
    return value


@router.get("/status")
def setup_status(sector: str | None = None, db: Session = Depends(get_db)):
    """What is still missing before the analysis can run in full."""
    get = lambda k: (db.get(Setting, k).value if db.get(Setting, k) else {}) or {}
    factors, sectors_cfg, scen = get("emission_factors"), get("sectors"), get("scenarios")
    missing_factors = [m["label"] for c, m in factor_metrics().items() if c not in factors]
    steps = [
        {"step": "Emission factors", "done": not missing_factors,
         "detail": "All entered" if not missing_factors else f"Missing: {', '.join(missing_factors)}"},
        {"step": "Sector weights and benchmarks", "done": bool(sectors_cfg) and (sector is None or sector in sectors_cfg),
         "detail": f"Sectors set up: {', '.join(sectors_cfg) or 'none'}"},
        {"step": "Scenarios", "done": bool(scen), "detail": f"{len(scen)} scenario(s)"},
    ]
    if sector and sector in sectors_cfg:
        missing_kpis = [kpis()[k]["label"] for k in kpis() if k not in sectors_cfg[sector]["benchmarks"]]
        if missing_kpis:
            steps[1]["detail"] += f". '{sector}' has no benchmark for: {', '.join(missing_kpis)}"
    return {"ready": all(s["done"] for s in steps), "steps": steps}
