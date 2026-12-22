from pydantic import BaseModel, Field, field_validator


class CompanyIn(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    cin: str | None = None
    sector: str = Field(min_length=2, max_length=50)
    state: str | None = None
    listed: bool = False


    @field_validator("sector")
    @classmethod
    def normal_sector(cls, v: str) -> str:
        # Matches the sector names in Settings, which are stored in lower case.
        return v.strip().lower()


class CompanyOut(CompanyIn):
    id: int


class SiteIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    city: str | None = None
    state: str | None = None
    hazards: list[str] = []

    @field_validator("hazards")
    @classmethod
    def known_hazards(cls, v):
        allowed = {"flood", "heat", "water_stress", "cyclone"}
        bad = set(v) - allowed
        if bad:
            raise ValueError(f"Unknown hazards {bad}. Allowed: {sorted(allowed)}")
        return v


class SiteOut(SiteIn):
    id: int


FY_PATTERN = r"^FY20\d{2}-\d{2}$"


class ValueIn(BaseModel):
    metric_code: str
    value: float
    site_id: int | None = None
    source_document_id: int | None = None
    note: str | None = None


class ValuesBulkIn(BaseModel):
    fy: str = Field(pattern=FY_PATTERN, examples=["FY2025-26"])
    values: list[ValueIn]


class ValueOut(BaseModel):
    id: int
    fy: str
    metric_code: str
    value: float
    unit: str
    status: str
    site_id: int | None
    source_document_id: int | None
    entry_method: str
    updated_by: str
    note: str | None = None


class StatusChange(BaseModel):
    value_ids: list[int]
    comment: str | None = None


class Levers(BaseModel):
    renewable_share_pct: float | None = Field(default=None, ge=0, le=100)
    efficiency_gain_pct: float = Field(default=0, ge=0, le=90)
    fuel_to_electric_pct: float = Field(default=0, ge=0, le=100)
    # Needed only with fuel_to_electric_pct: kWh of electricity that replaces one litre of diesel.
    kwh_per_litre_replaced: float | None = Field(default=None, gt=0, le=100)


class ScenarioIn(BaseModel):
    fy: str = Field(pattern=FY_PATTERN)
    annual_reduction_pct: float = Field(default=0, ge=0, le=50)
    levers: Levers | None = None


class TargetIn(BaseModel):
    name: str
    base_fy: str = Field(pattern=FY_PATTERN)
    target_year: int = Field(ge=2026, le=2070)
    reduction_pct: float = Field(gt=0, le=100)


class DocumentTextIn(BaseModel):
    filename: str
    doc_type: str = "other"
    text: str = Field(min_length=5)


class ExtractApplyIn(BaseModel):
    fy: str = Field(pattern=FY_PATTERN)
    site_id: int | None = None
    items: list[ValueIn]


class CopilotIn(BaseModel):
    fy: str = Field(pattern=FY_PATTERN)
    question: str = Field(min_length=3, max_length=2000)


class DraftIn(BaseModel):
    fy: str = Field(pattern=FY_PATTERN)
    section: str
    tone: str = "formal"


class ClaimIn(BaseModel):
    fy: str = Field(pattern=FY_PATTERN)
    claim: str = Field(min_length=5, max_length=1000)


class SupplierIn(BaseModel):
    name: str
    category: str = "goods"
    annual_spend_inr: float = Field(default=0, ge=0)
    is_msme: bool = False


class SupplierResponseIn(BaseModel):
    scope1_tco2e: float | None = Field(default=None, ge=0)
    scope2_tco2e: float | None = Field(default=None, ge=0)
    renewable_share_pct: float | None = Field(default=None, ge=0, le=100)
    has_ethics_policy: bool | None = None
    has_human_rights_policy: bool | None = None
    women_workforce_pct: float | None = Field(default=None, ge=0, le=100)
    # Scope 3 for the buying company: the supplier's emissions for what it supplied to them this year
    allocated_tco2e: float | None = Field(default=None, ge=0)


ROLE_PATTERN = r"^(auditor|viewer|data_entry|approver|admin)$"
EMAIL_PATTERN = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"


class RegisterIn(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    email: str = Field(min_length=5, max_length=200, pattern=EMAIL_PATTERN)
    password: str = Field(min_length=8, max_length=200)


class LoginIn(BaseModel):
    email: str = Field(max_length=200)
    password: str = Field(max_length=200)


class MemberIn(BaseModel):
    email: str = Field(min_length=5, max_length=200, pattern=EMAIL_PATTERN)
    role: str = Field(pattern=ROLE_PATTERN)
    # Needed only when this person has no account yet: their first password, shared with them by you.
    name: str | None = Field(default=None, max_length=200)
    password: str | None = Field(default=None, min_length=8, max_length=200)


class RoleIn(BaseModel):
    role: str = Field(pattern=ROLE_PATTERN)


SCOPE3_METHOD_PATTERN = r"^(supplier|activity|spend)$"


class Scope3EntryIn(BaseModel):
    fy: str = Field(pattern=FY_PATTERN)
    category: int = Field(ge=1, le=15)
    method: str = Field(pattern=SCOPE3_METHOD_PATTERN)
    description: str = Field(min_length=3, max_length=300)
    quantity: float = Field(ge=0)
    # Needed for activity and spend: the key of a Scope 3 factor in Settings
    factor_key: str | None = Field(default=None, max_length=60)
    source_document_id: int | None = None
    note: str | None = Field(default=None, max_length=2000)


class Scope3StatusChange(BaseModel):
    entry_ids: list[int]
    comment: str | None = Field(default=None, max_length=1000)


class SupplierToScope3In(BaseModel):
    fy: str = Field(pattern=FY_PATTERN)
    category: int = Field(ge=1, le=15)
