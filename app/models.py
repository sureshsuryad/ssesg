"""Database tables.

Design:
- One reusable dataset: every number is a MetricValue, reused by score, reports and scenarios.
- Sites and roll-ups: values can be entered per site and roll up to the company.
- Approval workflow: draft -> submitted -> approved / rejected.
- Evidence and lineage: each value can point to its source document.
- Hash-chained audit log: every change is logged and tamper-evident.
- Supplier module: value-chain data for BRSR Core.
- Settings: every reference number (factors, scenarios, benchmarks, weights) is entered by the user.
"""
from datetime import date, datetime, timezone

from sqlalchemy import JSON, Date, DateTime, Float, ForeignKey, Integer, LargeBinary, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Company(Base):
    __tablename__ = "companies"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    cin: Mapped[str | None] = mapped_column(String(30), nullable=True)
    sector: Mapped[str] = mapped_column(String(50), default="manufacturing")
    state: Mapped[str | None] = mapped_column(String(80), nullable=True)
    listed: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    sites: Mapped[list["Site"]] = relationship(back_populates="company", cascade="all, delete-orphan")
    values: Mapped[list["MetricValue"]] = relationship(back_populates="company", cascade="all, delete-orphan")


class CompanyProfile(Base):
    """How the company reports: country, currency, reporting period, base year, boundary, modules in use.

    A separate table (not new columns on companies) because there are no migrations.
    """
    __tablename__ = "company_profiles"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"), unique=True)
    country: Mapped[str] = mapped_column(String(2), default="IN")
    currency: Mapped[str] = mapped_column(String(3), default="INR")
    # apr_mar: FY2025-26 = 1 Apr 2025 - 31 Mar 2026 (India). jan_dec: FY2025-26 is shown as 2025 (calendar year).
    reporting_period: Mapped[str] = mapped_column(String(10), default="apr_mar")
    base_year: Mapped[str | None] = mapped_column(String(9), nullable=True)
    boundary: Mapped[str] = mapped_column(String(30), default="operational_control")
    modules: Mapped[list] = mapped_column(JSON, default=list)
    setup_done: Mapped[bool] = mapped_column(default=False)
    updated_by: Mapped[str] = mapped_column(String(200), default="system")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class Site(Base):
    __tablename__ = "sites"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"))
    name: Mapped[str] = mapped_column(String(200))
    city: Mapped[str | None] = mapped_column(String(100), nullable=True)
    state: Mapped[str | None] = mapped_column(String(80), nullable=True)
    # Simple physical-risk tags for scenario analysis: flood, heat, water_stress, cyclone
    hazards: Mapped[list] = mapped_column(JSON, default=list)
    company: Mapped[Company] = relationship(back_populates="sites")


class Document(Base):
    """Evidence file or pasted text (bill, invoice, HR register) that backs a number."""
    __tablename__ = "documents"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"))
    filename: Mapped[str] = mapped_column(String(255))
    doc_type: Mapped[str] = mapped_column(String(50), default="other")
    text: Mapped[str] = mapped_column(Text, default="")
    uploaded_by: Mapped[str] = mapped_column(String(200), default="system")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class EvidenceFile(Base):
    """The original uploaded file behind a Document, with its SHA-256 fingerprint.

    Kept so anyone can download the exact bill a number came from and check it was not changed.
    """
    __tablename__ = "evidence_files"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    document_id: Mapped[int] = mapped_column(ForeignKey("documents.id"), unique=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"))
    sha256: Mapped[str] = mapped_column(String(64), index=True)
    content_type: Mapped[str] = mapped_column(String(100))
    size_bytes: Mapped[int] = mapped_column(Integer)
    # How the text was obtained: plain (text/csv file), pdf_text (PDF text layer), ai_ocr (read by Claude), none
    text_source: Mapped[str] = mapped_column(String(20))
    data: Mapped[bytes] = mapped_column(LargeBinary)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class MetricValue(Base):
    __tablename__ = "metric_values"
    __table_args__ = (UniqueConstraint("company_id", "site_id", "fy", "metric_code", name="uq_value"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"))
    site_id: Mapped[int | None] = mapped_column(ForeignKey("sites.id"), nullable=True)
    fy: Mapped[str] = mapped_column(String(10))  # e.g. FY2025-26
    metric_code: Mapped[str] = mapped_column(String(60))
    value: Mapped[float] = mapped_column(Float)
    unit: Mapped[str] = mapped_column(String(30))
    status: Mapped[str] = mapped_column(String(20), default="draft")  # draft|submitted|approved|rejected
    source_document_id: Mapped[int | None] = mapped_column(ForeignKey("documents.id"), nullable=True)
    entry_method: Mapped[str] = mapped_column(String(20), default="manual")  # manual|ai_extracted|import|copied|supplier
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_by: Mapped[str] = mapped_column(String(200), default="system")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)
    company: Mapped[Company] = relationship(back_populates="values")


class MonthlyValue(Base):
    """One month of activity data (e.g. the March electricity bill) for a site or the whole company.

    Months are a worksheet: they are summed into the yearly MetricValue (a draft) only when all
    months are present, so review and the four-eyes rule still happen on the yearly number.
    """
    __tablename__ = "monthly_values"
    __table_args__ = (UniqueConstraint("company_id", "site_key", "fy", "metric_code", "month", name="uq_monthly"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"), index=True)
    site_id: Mapped[int | None] = mapped_column(ForeignKey("sites.id"), nullable=True)
    site_key: Mapped[int] = mapped_column(Integer, default=0)  # site_id or 0 for company level (unique index needs a value)
    fy: Mapped[str] = mapped_column(String(10))
    metric_code: Mapped[str] = mapped_column(String(60))
    month: Mapped[int] = mapped_column(Integer)  # 1..12 = position in the reporting year (1 = April for apr_mar)
    value: Mapped[float] = mapped_column(Float)  # in the metric's unit
    entered_value: Mapped[float] = mapped_column(Float)
    entered_unit: Mapped[str] = mapped_column(String(30))
    updated_by: Mapped[str] = mapped_column(String(200), default="system")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class DataOwner(Base):
    """Who provides a metric (optionally for one site), how often and how many days after the period it is due."""
    __tablename__ = "data_owners"
    __table_args__ = (UniqueConstraint("company_id", "metric_code", "site_key", name="uq_owner"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"), index=True)
    metric_code: Mapped[str] = mapped_column(String(60))
    site_id: Mapped[int | None] = mapped_column(ForeignKey("sites.id"), nullable=True)
    site_key: Mapped[int] = mapped_column(Integer, default=0)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    frequency: Mapped[str] = mapped_column(String(10), default="monthly")  # monthly | yearly
    due_days: Mapped[int] = mapped_column(Integer, default=15)
    created_by: Mapped[str] = mapped_column(String(200), default="system")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class BrsrAnswer(Base):
    """A written BRSR answer for one year, with an owner and the same draft -> submitted -> approved flow."""
    __tablename__ = "brsr_answers"
    __table_args__ = (UniqueConstraint("company_id", "fy", "question_id", name="uq_brsr_answer"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"), index=True)
    fy: Mapped[str] = mapped_column(String(10))
    question_id: Mapped[str] = mapped_column(String(40))
    text: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(20), default="draft")
    owner_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    copied_from: Mapped[str | None] = mapped_column(String(10), nullable=True)  # FY the text was copied from
    updated_by: Mapped[str] = mapped_column(String(200), default="system")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class Supplier(Base):
    __tablename__ = "suppliers"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"))
    name: Mapped[str] = mapped_column(String(200))
    category: Mapped[str] = mapped_column(String(100), default="goods")
    annual_spend_inr: Mapped[float] = mapped_column(Float, default=0.0)
    is_msme: Mapped[bool] = mapped_column(default=False)
    # Answers to the supplier questionnaire, e.g. {"scope1_t": 120, "scope2_t": 300, "has_ethics_policy": 1}
    responses: Mapped[dict] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(20), default="invited")  # invited|responded
    access_token: Mapped[str] = mapped_column(String(64))


class Target(Base):
    __tablename__ = "targets"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"))
    name: Mapped[str] = mapped_column(String(200))
    base_fy: Mapped[str] = mapped_column(String(10))
    target_year: Mapped[int] = mapped_column(Integer)
    reduction_pct: Mapped[float] = mapped_column(Float)  # % cut in Scope 1+2 vs base year


class TargetDetail(Base):
    """What a target covers and its type, kept beside `targets` (no migrations). All values come from the user."""
    __tablename__ = "target_details"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    target_id: Mapped[int] = mapped_column(ForeignKey("targets.id"), unique=True)
    scope: Mapped[str] = mapped_column(String(10), default="s12")  # s12 = Scope 1+2, s3 = Scope 3
    kind: Mapped[str] = mapped_column(String(20), default="near_term")  # near_term | long_term | net_zero
    sbti_status: Mapped[str] = mapped_column(String(20), default="none")  # none | committed | validated (as stated)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)


class ReductionProject(Base):
    """A planned or running emission-reduction project. Expected savings and costs are the company's own estimates."""
    __tablename__ = "reduction_projects"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"), index=True)
    name: Mapped[str] = mapped_column(String(200))
    lever: Mapped[str] = mapped_column(String(30))
    scope: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(20), default="idea")  # idea | planned | in_progress | done | dropped
    start_fy: Mapped[str | None] = mapped_column(String(10), nullable=True)
    expected_tco2e_per_year: Mapped[float] = mapped_column(Float)
    capex_inr: Mapped[float | None] = mapped_column(Float, nullable=True)
    annual_saving_inr: Mapped[float | None] = mapped_column(Float, nullable=True)
    life_years: Mapped[int | None] = mapped_column(Integer, nullable=True)
    owner: Mapped[str | None] = mapped_column(String(200), nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_by: Mapped[str] = mapped_column(String(200), default="system")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class CarbonCredit(Base):
    """A block of carbon credits held or retired. Never subtracted from gross emissions; reported beside them."""
    __tablename__ = "carbon_credits"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"), index=True)
    registry_name: Mapped[str] = mapped_column("registry", String(100))  # "registry" is reserved by SQLAlchemy
    project_name: Mapped[str] = mapped_column(String(200))
    serial: Mapped[str | None] = mapped_column(String(200), nullable=True)
    credit_type: Mapped[str] = mapped_column(String(20))  # avoidance | removal
    vintage: Mapped[int] = mapped_column(Integer)
    quantity_tco2e: Mapped[float] = mapped_column(Float)
    status: Mapped[str] = mapped_column(String(20), default="held")  # held | retired
    retired_fy: Mapped[str | None] = mapped_column(String(10), nullable=True)
    source_document_id: Mapped[int | None] = mapped_column(ForeignKey("documents.id"), nullable=True)
    updated_by: Mapped[str] = mapped_column(String(200), default="system")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class MaterialityTopic(Base):
    """One topic in a year's double materiality assessment, scored 1-5 by the company on both dimensions."""
    __tablename__ = "materiality_topics"
    __table_args__ = (UniqueConstraint("company_id", "fy", "topic_key", name="uq_materiality_topic"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"), index=True)
    fy: Mapped[str] = mapped_column(String(10))
    topic_key: Mapped[str] = mapped_column(String(40))  # a key from materiality_topics.json, or "threshold"
    impact: Mapped[int] = mapped_column(Integer)  # impact on people and planet, 1-5 (for "threshold": the cut-off)
    financial: Mapped[int] = mapped_column(Integer)  # effect on the company's finances, 1-5
    rationale: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_by: Mapped[str] = mapped_column(String(200), default="system")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class Product(Base):
    """A product for a cradle-to-gate footprint. Output and allocation share are the company's own figures."""
    __tablename__ = "products"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"), index=True)
    name: Mapped[str] = mapped_column(String(200))
    unit: Mapped[str] = mapped_column(String(40))  # declared unit, e.g. "kg of yarn", "one pump"
    annual_output: Mapped[float] = mapped_column(Float)  # units made in the year
    allocation_pct: Mapped[float] = mapped_column(Float)  # share of the company's Scope 1+2 that belongs to this product
    fy: Mapped[str] = mapped_column(String(10))
    updated_by: Mapped[str] = mapped_column(String(200), default="system")


class ProductMaterial(Base):
    """A bill-of-materials line: quantity per declared unit, with a Scope 3 factor from Settings."""
    __tablename__ = "product_materials"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), index=True)
    description: Mapped[str] = mapped_column(String(200))
    factor_key: Mapped[str] = mapped_column(String(60))
    quantity_per_unit: Mapped[float] = mapped_column(Float)


class Scope3Entry(Base):
    """One Scope 3 line: a category, how it is measured (method) and the quantity behind it.

    supplier: quantity is the supplier's own tCO2e for what they supplied to you.
    activity / spend: quantity x the Scope 3 factor `factor_key` entered in Settings.
    Same approval workflow as metric values: draft -> submitted -> approved / rejected.
    """
    __tablename__ = "scope3_entries"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"))
    fy: Mapped[str] = mapped_column(String(10))
    category: Mapped[int] = mapped_column(Integer)  # 1-15
    method: Mapped[str] = mapped_column(String(20))  # supplier | activity | spend
    description: Mapped[str] = mapped_column(String(300))
    quantity: Mapped[float] = mapped_column(Float)
    unit: Mapped[str] = mapped_column(String(30))
    factor_key: Mapped[str | None] = mapped_column(String(60), nullable=True)
    supplier_id: Mapped[int | None] = mapped_column(ForeignKey("suppliers.id"), nullable=True)
    source_document_id: Mapped[int | None] = mapped_column(ForeignKey("documents.id"), nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="draft")
    updated_by: Mapped[str] = mapped_column(String(200))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class Setting(Base):
    """User-entered reference numbers: emission factors, scenarios, sector weights and benchmarks."""
    __tablename__ = "settings"
    key: Mapped[str] = mapped_column(String(50), primary_key=True)
    value: Mapped[dict] = mapped_column(JSON, default=dict)
    updated_by: Mapped[str] = mapped_column(String(200), default="system")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class AuditLog(Base):
    """Append-only, hash-chained log. Editing any row breaks the chain and is detected by /audit/verify."""
    __tablename__ = "audit_log"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    actor: Mapped[str] = mapped_column(String(200))
    action: Mapped[str] = mapped_column(String(60))
    entity: Mapped[str] = mapped_column(String(60))
    entity_id: Mapped[str] = mapped_column(String(60))
    before: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    after: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[str] = mapped_column(String(40))
    prev_hash: Mapped[str] = mapped_column(String(64), unique=True)
    hash: Mapped[str] = mapped_column(String(64))


class User(Base):
    """A person who signs in. Platform admins (is_admin) can see every company and change Settings."""
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    email: Mapped[str] = mapped_column(String(200), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(200))
    password_hash: Mapped[str] = mapped_column(String(300))
    is_admin: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Firm(Base):
    """An ESG consulting firm that runs reporting for several client companies."""
    __tablename__ = "firms"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class FirmMember(Base):
    """A person in a firm. partner = admin in every client; consultant = approver in every client.
    A person belongs to at most one firm."""
    __tablename__ = "firm_members"
    __table_args__ = (UniqueConstraint("user_id", name="uq_firm_member_user"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    firm_id: Mapped[int] = mapped_column(ForeignKey("firms.id"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    role: Mapped[str] = mapped_column(String(20))  # partner | consultant


class FirmClient(Base):
    """A client company the firm works for, with what the firm does for it and by when."""
    __tablename__ = "firm_clients"
    __table_args__ = (UniqueConstraint("company_id", name="uq_firm_client_company"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    firm_id: Mapped[int] = mapped_column(ForeignKey("firms.id"), index=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"))
    service: Mapped[str] = mapped_column(String(30), default="brsr")  # brsr | ghg | full | assurance_prep
    deadline: Mapped[date | None] = mapped_column(Date, nullable=True)
    lead_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Membership(Base):
    """What a user may do in one company.

    viewer: read only. data_entry: enter and submit data. approver: also approve or reject
    (never their own entries). admin: also manage sites, targets, suppliers and members.
    """
    __tablename__ = "memberships"
    __table_args__ = (UniqueConstraint("user_id", "company_id", name="uq_membership"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"))
    role: Mapped[str] = mapped_column(String(20))
