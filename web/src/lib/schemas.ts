import { z } from "zod";

/** Response shapes of the ESG Compass API. Every response is parsed with one of these. */

export const companySchema = z.object({
  id: z.number().int(),
  name: z.string(),
  cin: z.string().nullable(),
  sector: z.string(),
  state: z.string().nullable(),
  listed: z.boolean(),
});
export const companiesSchema = z.array(companySchema);
export type Company = z.infer<typeof companySchema>;

export const yearsSchema = z.array(z.string());

export const ROLES = ["auditor", "viewer", "data_entry", "approver", "admin"] as const;
export const roleSchema = z.enum(ROLES);
export type Role = z.infer<typeof roleSchema>;

export const userSchema = z.object({
  id: z.number().int(),
  email: z.string(),
  name: z.string(),
  is_admin: z.boolean(),
  companies: z.array(z.object({ id: z.number().int(), name: z.string(), role: roleSchema })),
});
export type User = z.infer<typeof userSchema>;

export const sessionSchema = z.object({ access_token: z.string(), user: userSchema });

export const myRoleSchema = z.object({
  company_id: z.number().int(),
  role: roleSchema.nullable(),
});
export type MyRole = z.infer<typeof myRoleSchema>;

const gapSchema = z.object({
  kpi: z.string(),
  label: z.string(),
  pillar: z.enum(["E", "S", "G"]),
  potential_points: z.number(),
  missing_data: z.boolean(),
  action: z.string(),
});
export type Gap = z.infer<typeof gapSchema>;

const missingFactorSchema = z.object({ metric: z.string(), label: z.string() });
export type MissingFactor = z.infer<typeof missingFactorSchema>;

const emissionsSummarySchema = z.object({
  scope1_tco2e: z.number(),
  scope2_location_tco2e: z.number(),
  scope2_market_tco2e: z.number(),
  total_tco2e: z.number(),
  intensity_t_per_inr_crore: z.number().nullable(),
  intensity_t_per_employee: z.number().nullable(),
  renewable_share_pct: z.number().nullable(),
  /** False when activity data has no emission factor yet: the totals leave those metrics out. */
  complete: z.boolean(),
  missing_factors: z.array(missingFactorSchema),
  method: z.string(),
});

const emissionLineSchema = z.object({
  metric: z.string(),
  label: z.string(),
  quantity: z.number(),
  factor: z.number(),
  factor_unit: z.string(),
  scope: z.number().int(),
  tco2e: z.number(),
  source: z.string().nullable(),
  factor_year: z.number().int().nullable(),
});

export const emissionsSchema = emissionsSummarySchema.extend({
  lines: z.array(emissionLineSchema),
});
export type Emissions = z.infer<typeof emissionsSchema>;

export const dashboardSchema = z.object({
  company: z.string(),
  fy: z.string(),
  years_available: z.array(z.string()),
  score: z.object({
    overall: z.number().nullable(),
    band: z.string().nullable(),
    pillars: z.object({
      E: z.number().nullable(),
      S: z.number().nullable(),
      G: z.number().nullable(),
    }),
    kpi_coverage_pct: z.number(),
    top_gaps: z.array(gapSchema),
    /** False until weights and benchmarks for the company's sector are entered in Settings. */
    configured: z.boolean(),
    message: z.string().nullable(),
  }),
  emissions: emissionsSummarySchema,
  emissions_yoy_pct: z.number().nullable(),
  quality: z.object({
    completeness_pct: z.number(),
    errors: z.number().int(),
    warnings: z.number().int(),
    ready_to_report: z.boolean(),
  }),
  framework_coverage: z.record(z.string(), z.number()),
  scope3: z.lazy(() => scope3DashboardSchema).optional(),
  evidence: z.lazy(() => evidenceDashboardSchema).optional(),
});
export type Dashboard = z.infer<typeof dashboardSchema>;

export const metricSchema = z.object({
  code: z.string(),
  label: z.string(),
  unit: z.string(),
  pillar: z.enum(["F", "E", "S", "G"]),
  required: z.boolean(),
  brsr: z.string().nullable(),
  brsr_core: z.string().nullable(),
  gri: z.string().nullable(),
  tcfd: z.string().nullable(),
  emission_scope: z.number().int().nullable(),
});
export const metricsSchema = z.array(metricSchema);
export type Metric = z.infer<typeof metricSchema>;

export const VALUE_STATUSES = ["draft", "submitted", "approved", "rejected"] as const;
export const valueSchema = z.object({
  id: z.number().int(),
  fy: z.string(),
  metric_code: z.string(),
  value: z.number(),
  unit: z.string(),
  status: z.enum(VALUE_STATUSES),
  site_id: z.number().int().nullable(),
  source_document_id: z.number().int().nullable(),
  entry_method: z.string(),
  updated_by: z.string(),
});
export const valuesSchema = z.array(valueSchema);
export type MetricValue = z.infer<typeof valueSchema>;

const scenarioRowSchema = z.object({
  year: z.number().int(),
  emissions_tco2e: z.number(),
  carbon_price_inr_per_t: z.number(),
  carbon_cost_inr: z.number(),
  physical_risk_cost_inr: z.number(),
  total_climate_cost_inr: z.number(),
  pct_of_ebitda: z.number().nullable(),
  saving_vs_no_action_inr: z.number(),
});
export const scenarioResultSchema = z.object({
  base_fy: z.string(),
  base_year_emissions_tco2e: z.number(),
  after_levers_tco2e: z.number(),
  annual_reduction_pct: z.number(),
  scenarios: z.record(
    z.string(),
    z.object({
      label: z.string(),
      source: z.string().nullable(),
      rows: z.array(scenarioRowSchema),
    }),
  ),
  headline: z.string(),
  note: z.string(),
});
export type ScenarioResult = z.infer<typeof scenarioResultSchema>;

export const targetSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  base_fy: z.string(),
  base_tco2e: z.number(),
  target_year: z.number().int(),
  reduction_pct: z.number(),
  complete: z.boolean(),
  missing_factors: z.array(missingFactorSchema),
  pathway: z.array(z.object({ year: z.number().int(), target_tco2e: z.number() })),
  actuals: z.array(
    z.object({
      fy: z.string(),
      tco2e: z.number(),
      complete: z.boolean(),
      reduction_vs_base_pct: z.number().nullable(),
    }),
  ),
});
export const targetsSchema = z.array(targetSchema);
export type Target = z.infer<typeof targetSchema>;

export const memberSchema = z.object({
  user_id: z.number().int(),
  email: z.string(),
  name: z.string(),
  role: roleSchema,
});
export const membersSchema = z.array(memberSchema);
export type Member = z.infer<typeof memberSchema>;

export const auditEntrySchema = z.object({
  id: z.number().int(),
  at: z.string(),
  actor: z.string(),
  action: z.string(),
  entity: z.string(),
  entity_id: z.string(),
  before: z.record(z.string(), z.unknown()).nullable(),
  after: z.record(z.string(), z.unknown()).nullable(),
  hash: z.string(),
});
export const auditSchema = z.array(auditEntrySchema);
export type AuditEntry = z.infer<typeof auditEntrySchema>;

export const verifySchema = z.object({
  valid: z.boolean(),
  entries_checked: z.number().int(),
  broken_at_id: z.number().int().nullable(),
});

export const supplierSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  category: z.string(),
  annual_spend_inr: z.number(),
  is_msme: z.boolean(),
  status: z.string(),
  risk: z.enum(["low", "medium", "high", "unknown"]),
  responses: z.record(z.string(), z.unknown()),
  portal_token: z.string(),
});
export const suppliersSchema = z.array(supplierSchema);
export type Supplier = z.infer<typeof supplierSchema>;

export const supplierSummarySchema = z.object({
  suppliers: z.number().int(),
  response_rate_pct: z.number().optional(),
  msme_spend_share_pct: z.number().optional(),
  reported_supplier_emissions_tco2e: z.number().optional(),
  spend_share_high_risk_pct: z.number().optional(),
  spend_share_unknown_pct: z.number().optional(),
});
export type SupplierSummary = z.infer<typeof supplierSummarySchema>;

export const invitedSupplierSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  portal_token: z.string(),
});

export const portalSchema = z.object({
  supplier: z.string(),
  requested_by: z.string(),
  status: z.string(),
  questions: z.array(z.string()),
});
export type Portal = z.infer<typeof portalSchema>;

export const aiStatusSchema = z.object({
  mode: z.enum(["claude", "offline"]),
  draft_sections: z.array(z.string()),
});
export const copilotSchema = z.object({ mode: z.string(), answer: z.string() });
export const draftSchema = z.object({ mode: z.string(), section: z.string(), text: z.string() });
export const claimSchema = z.object({
  mode: z.string(),
  verdict: z.string(),
  reason: z.string(),
  safer_wording: z.string().nullable().optional(),
});
export type ClaimResult = z.infer<typeof claimSchema>;
export const documentSchema = z.object({ id: z.number().int(), filename: z.string() });
export const extractSchema = z.object({
  document_id: z.number().int(),
  mode: z.string(),
  items: z.array(
    z.object({
      metric_code: z.string(),
      value: z.number(),
      unit: z.string().nullable().optional(),
      confidence: z.number().nullable().optional(),
      evidence: z.string().nullable().optional(),
      /** True when the quoted evidence is really in the document and contains the number. */
      grounded: z.boolean().default(false),
      warning: z.string().nullable().optional(),
    }),
  ),
});
export type Extraction = z.infer<typeof extractSchema>;

export const healthSchema = z.object({
  status: z.string(),
  signup_open: z.boolean().default(true),
  admin_configured: z.boolean().default(false),
});

/** Financial year as the API stores it, e.g. FY2025-26. */
export const fySchema = z.string().regex(/^FY20\d{2}-\d{2}$/);

export const frameworksSchema = z.record(
  z.string(),
  z.object({
    mapped_datapoints: z.number().int(),
    filled: z.number().int(),
    coverage_pct: z.number(),
    missing: z.array(z.object({ metric: z.string(), label: z.string(), reference: z.string().nullable() })),
  }),
);
export type Frameworks = z.infer<typeof frameworksSchema>;

// Sites

export const HAZARDS = ["flood", "heat", "water_stress", "cyclone"] as const;
export const hazardSchema = z.enum(HAZARDS);
export type Hazard = z.infer<typeof hazardSchema>;

export const siteSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  city: z.string().nullable(),
  state: z.string().nullable(),
  hazards: z.array(hazardSchema),
});
export const sitesSchema = z.array(siteSchema);
export type Site = z.infer<typeof siteSchema>;

// Settings: every reference value, entered by the platform admin

export const PILLARS = ["E", "S", "G"] as const;

const storedFactorSchema = z.object({
  scope: z.number().int(),
  value: z.number(),
  unit: z.string(),
  source: z.string(),
  year: z.number().int(),
});
export type StoredFactor = z.infer<typeof storedFactorSchema>;

const benchmarkSchema = z.object({ worst: z.number(), best: z.number(), weight: z.number() });
export type Benchmark = z.infer<typeof benchmarkSchema>;

export const sectorSettingsSchema = z.object({
  weights: z.object({ E: z.number(), S: z.number(), G: z.number() }),
  benchmarks: z.record(z.string(), benchmarkSchema),
});
export type SectorSettings = z.infer<typeof sectorSettingsSchema>;

const yearMap = z.record(z.string(), z.number());
export const scenarioSettingsSchema = z.object({
  label: z.string(),
  source: z.string(),
  carbon_price_inr_per_t: yearMap,
  grid_factor_change_pct: yearMap,
  physical_risk_pct_revenue: yearMap,
  hazard_uplift_pct: z.record(z.string(), z.number()).default({}),
});
export type ScenarioSettings = z.infer<typeof scenarioSettingsSchema>;

export const settingsSchema = z.object({
  emission_factors: z.record(z.string(), storedFactorSchema),
  sectors: z.record(z.string(), sectorSettingsSchema),
  scenarios: z.record(z.string(), scenarioSettingsSchema),
  scope3_factors: z.record(z.string(), z.lazy(() => scope3FactorSchema)).default({}),
});
export type Settings = z.infer<typeof settingsSchema>;

export const kpisSchema = z.record(
  z.string(),
  z.object({
    pillar: z.enum(PILLARS),
    label: z.string(),
    direction: z.string(),
    action: z.string(),
  }),
);
export type KpiDefinitions = z.infer<typeof kpisSchema>;

export const factorMetricsSchema = z.array(
  z.object({
    metric_code: z.string(),
    label: z.string(),
    unit: z.string(),
    scope: z.number().int(),
    factor_unit: z.string(),
  }),
);
export type FactorMetric = z.infer<typeof factorMetricsSchema>[number];

export const setupStatusSchema = z.object({
  ready: z.boolean(),
  steps: z.array(z.object({ step: z.string(), done: z.boolean(), detail: z.string() })),
});
export type SetupStatus = z.infer<typeof setupStatusSchema>;

// Scope 3 (value chain): 15 GHG Protocol categories, three methods, factors entered in Settings

export const SCOPE3_METHODS = ["supplier", "activity", "spend"] as const;
export const scope3MethodSchema = z.enum(SCOPE3_METHODS);
export type Scope3Method = z.infer<typeof scope3MethodSchema>;

export const scope3FactorSchema = z.object({
  label: z.string(),
  method: z.enum(["activity", "spend"]),
  unit: z.string(),
  value: z.number(),
  source: z.string(),
  year: z.number().int(),
});
export type Scope3Factor = z.infer<typeof scope3FactorSchema>;

export const scope3CategoriesSchema = z.object({
  categories: z.array(
    z.object({ category: z.number().int(), label: z.string(), direction: z.string(), examples: z.string() }),
  ),
  methods: z.array(
    z.object({
      method: scope3MethodSchema,
      label: z.string(),
      quality: z.string(),
      uncertainty: z.string(),
      help: z.string(),
    }),
  ),
});
export type Scope3Categories = z.infer<typeof scope3CategoriesSchema>;

export const scope3EntrySchema = z.object({
  id: z.number().int(),
  fy: z.string(),
  category: z.number().int(),
  method: scope3MethodSchema,
  description: z.string(),
  quantity: z.number(),
  unit: z.string(),
  factor_key: z.string().nullable(),
  supplier_id: z.number().int().nullable(),
  note: z.string().nullable(),
  status: z.enum(VALUE_STATUSES),
  updated_by: z.string(),
});
export const scope3EntriesSchema = z.array(scope3EntrySchema);
export type Scope3Entry = z.infer<typeof scope3EntrySchema>;

const scope3MissingSchema = z.object({ factor_key: z.string(), method: z.string(), entries: z.number().int() });
const scope3CategoryTotalSchema = z.object({
  category: z.number().int(),
  label: z.string(),
  direction: z.string(),
  tco2e: z.number(),
  entries: z.number().int(),
  share_pct: z.number().nullable(),
  methods: z.record(z.string(), z.number()),
});
const scope3MixSchema = z.object({
  method: scope3MethodSchema,
  label: z.string(),
  quality: z.string(),
  uncertainty: z.string(),
  tco2e: z.number(),
  share_pct: z.number().nullable(),
});

export const scope3DashboardSchema = z.object({
  total_tco2e: z.number(),
  entries: z.number().int(),
  complete: z.boolean(),
  missing_factors: z.array(scope3MissingSchema),
  categories: z.array(scope3CategoryTotalSchema),
  method_mix: z.array(scope3MixSchema),
});

export const scope3SummarySchema = scope3DashboardSchema.extend({
  fy: z.string(),
  categories_not_reported: z.array(z.object({ category: z.number().int(), label: z.string() })),
  lines: z.array(
    z.object({
      id: z.number().int().nullable(),
      tco2e: z.number().nullable(),
      factor: z.number().nullable(),
      factor_unit: z.string().nullable(),
      source: z.string().nullable(),
      factor_year: z.number().int().nullable(),
    }),
  ),
  note: z.string(),
});
export type Scope3Summary = z.infer<typeof scope3SummarySchema>;

/** An evidence document: the original file is kept with its SHA-256 fingerprint. */
export const evidenceSchema = z.object({
  id: z.number().int(),
  filename: z.string(),
  doc_type: z.string(),
  uploaded_by: z.string(),
  created_at: z.string(),
  text_chars: z.number().int(),
  duplicate: z.boolean(),
  sha256: z.string().nullable(),
  content_type: z.string(),
  size_bytes: z.number().int(),
  text_source: z.enum(["plain", "pdf_text", "ai_ocr", "none", "pasted"]),
  has_file: z.boolean(),
  message: z.string().nullable(),
});
export type Evidence = z.infer<typeof evidenceSchema>;

export const importRowSchema = z.object({
  row: z.number().int(),
  metric_code: z.string(),
  label: z.string(),
  unit: z.string(),
  site: z.string().nullable(),
  site_id: z.number().int().nullable(),
  value: z.number(),
  note: z.string().nullable(),
  action: z.enum(["create", "update", "unchanged", "locked"]),
  old_value: z.number().nullable(),
  old_status: z.string().nullable(),
});
export const importResultSchema = z.object({
  fy: z.string(),
  rows: z.array(importRowSchema),
  errors: z.array(z.object({ row: z.number().int(), metric_code: z.string(), error: z.string() })),
  create: z.number().int(),
  update: z.number().int(),
  unchanged: z.number().int(),
  saved: z.number().int(),
  document_id: z.number().int().nullable(),
});
export type ImportResult = z.infer<typeof importResultSchema>;

export const copyPreviousSchema = z.object({
  from_fy: z.string(),
  fy: z.string(),
  copied: z.number().int(),
  skipped_existing: z.number().int(),
});

export const EVIDENCE_LEVELS = ["verified", "evidenced", "entered", "estimated"] as const;
export type EvidenceLevel = (typeof EVIDENCE_LEVELS)[number];

const evidenceLevelRowSchema = z.object({
  level: z.enum(EVIDENCE_LEVELS),
  label: z.string(),
  help: z.string(),
  count: z.number().int(),
  share_pct: z.number().nullable(),
});

export const evidenceDashboardSchema = z.object({
  total: z.number().int(),
  levels: z.array(evidenceLevelRowSchema),
  evidence_coverage_pct: z.number().nullable(),
  verified_pct: z.number().nullable(),
  emission_inputs: z.number().int(),
  emission_inputs_evidenced: z.number().int(),
});

const evidenceValueSchema = z.object({
  id: z.number().int(),
  metric_code: z.string(),
  site_id: z.number().int().nullable(),
  value: z.number(),
  status: z.string(),
  entry_method: z.string(),
  source_document_id: z.number().int().nullable(),
  document: z.string().nullable(),
  has_evidence: z.boolean(),
  level: z.enum(EVIDENCE_LEVELS),
  label: z.string(),
  unit: z.string().nullable(),
  pillar: z.string(),
  drives_emissions: z.boolean(),
});
export type EvidenceValue = z.infer<typeof evidenceValueSchema>;

export const evidenceQualitySchema = evidenceDashboardSchema.extend({
  fy: z.string(),
  counts: z.record(z.enum(EVIDENCE_LEVELS), z.number().int()),
  values: z.array(evidenceValueSchema),
  to_improve: z.array(evidenceValueSchema),
  message: z.string().nullable(),
});
export type EvidenceQuality = z.infer<typeof evidenceQualitySchema>;

/** How the company reports and which modules it uses (GET/PUT /companies/{id}/profile). */
export const MODULE_KEYS = ["scope3", "suppliers", "act", "ai"] as const;
export const profileSchema = z.object({
  country: z.string(),
  currency: z.string(),
  reporting_period: z.enum(["apr_mar", "jan_dec"]),
  base_year: z.string().nullable(),
  boundary: z.enum(["operational_control", "financial_control", "equity_share"]),
  modules: z.array(z.string()),
  simple: z.boolean().default(false),
  setup_done: z.boolean(),
  available_modules: z.record(z.string(), z.string()).optional(),
});
export type Profile = z.infer<typeof profileSchema>;

export const profileInputSchema = z.object({
  country: z.string().regex(/^[A-Z]{2}$/, "Use the 2-letter country code, for example IN"),
  currency: z.string().regex(/^[A-Z]{3}$/, "Use the 3-letter currency code, for example INR"),
  reporting_period: z.enum(["apr_mar", "jan_dec"]),
  base_year: fySchema.nullable(),
  boundary: z.enum(["operational_control", "financial_control", "equity_share"]),
  modules: z.array(z.enum(MODULE_KEYS)),
  simple: z.boolean(),
});
export type ProfileInput = z.infer<typeof profileInputSchema>;

const stepSchema = z.object({ done: z.boolean(), pct: z.number().nullable().optional(), detail: z.string() });
export const HOME_STEPS = ["setup", "collect", "review", "report"] as const;
export const homeSchema = z.object({
  fy: z.string(),
  role: roleSchema,
  steps: z.object({ setup: stepSchema, collect: stepSchema, review: stepSchema, report: stepSchema }),
  next: z.object({ key: z.string(), title: z.string(), detail: z.string(), action: z.string() }),
  waiting: z.array(z.object({ key: z.string(), count: z.number().int(), label: z.string() })),
  evidence_pct: z.number().nullable(),
  profile: profileSchema,
  start: z
    .object({
      profile_done: z.boolean(),
      sites: z.number().int(),
      members: z.number().int(),
      values: z.number().int(),
      sent: z.number().int(),
    })
    .optional(),
});
export type Home = z.infer<typeof homeSchema>;

/** Monthly worksheet (GET /companies/{id}/monthly). Values are in the metric's own unit. */
export const monthlySchema = z.object({
  fy: z.string(),
  site_id: z.number().int().nullable(),
  period: z.string(),
  months: z.array(z.object({ month: z.number().int(), label: z.string() })),
  metrics: z.array(
    z.object({
      metric_code: z.string(),
      label: z.string(),
      unit: z.string(),
      pillar: z.string(),
      units: z.array(z.string()),
      months: z.array(z.object({ month: z.number().int(), value: z.number().nullable(), entered: z.string().nullable() })),
      rollup: z.object({
        total: z.number().nullable(),
        filled: z.number().int(),
        missing: z.array(z.string()),
        complete: z.boolean(),
        span: z.string(),
      }),
      yearly: z.object({ value: z.number(), status: z.string(), method: z.string() }).nullable(),
      unusual: z
        .array(z.object({ month: z.number().int(), value: z.number(), median: z.number(), z: z.number().nullable() }))
        .default([]),
    }),
  ),
  unusual_rule: z.string().optional(),
});
export type Monthly = z.infer<typeof monthlySchema>;
export type MonthlyInput = {
  fy: string;
  site_id: number | null;
  entries: { metric_code: string; month: number; value: number | null; unit?: string }[];
};
export const rollupResultSchema = z.object({
  saved: z.array(z.object({ metric_code: z.string(), value: z.number(), status: z.string() })),
});

export const ownerSchema = z.object({
  id: z.number().int(),
  metric_code: z.string(),
  label: z.string(),
  site_id: z.number().int().nullable(),
  site: z.string().nullable(),
  email: z.string(),
  name: z.string(),
  frequency: z.enum(["monthly", "yearly"]),
  due_days: z.number().int(),
});
export const ownersSchema = z.array(ownerSchema);
export type Owner = z.infer<typeof ownerSchema>;
export const ownerInputSchema = z.object({
  metric_code: z.string().min(1, "Choose a metric"),
  site_id: z.number().int().positive().nullable(),
  email: z.email("Choose a team member"),
  frequency: z.enum(["monthly", "yearly"]),
  due_days: z.number().int().min(0).max(120),
});
export type OwnerInput = z.infer<typeof ownerInputSchema>;

export const TASK_STATES = ["sent_back", "overdue", "due_soon"] as const;
export const tasksSchema = z.object({
  fy: z.string(),
  today: z.string(),
  tasks: z.array(
    z.object({
      owner_id: z.number().int(),
      metric_code: z.string(),
      label: z.string(),
      site_id: z.number().int().nullable(),
      site: z.string().nullable(),
      email: z.string(),
      period: z.string(),
      month: z.number().int().optional(),
      due: z.string().nullable(),
      state: z.enum(TASK_STATES),
    }),
  ),
  counts: z.object({ sent_back: z.number().int(), overdue: z.number().int(), due_soon: z.number().int() }),
});
export type Tasks = z.infer<typeof tasksSchema>;

/** Which unit a monthly metric is entered in: only exact definitions (1 MWh = 1000 kWh). */
export const MONTHLY_UNITS = ["kWh", "litre", "kg", "m3", "tonne", "kL", "INR"] as const;

/** BRSR workbook (GET /companies/{id}/brsr). */
export const BRSR_STATES = ["missing", "draft", "submitted", "approved", "rejected"] as const;
const brsrValueSchema = z.object({
  metric_code: z.string().optional(),
  label: z.string(),
  unit: z.string(),
  value: z.number().nullable(),
  status: z.string().nullable().optional(),
});
const brsrAnswerSchema = z.object({
  id: z.number().int(),
  text: z.string(),
  status: z.enum(["draft", "submitted", "approved", "rejected"]),
  owner: z.string().nullable(),
  copied_from: z.string().nullable(),
  updated_by: z.string(),
});
export const brsrQuestionSchema = z.object({
  id: z.string(),
  section: z.string(),
  principle: z.number().int().nullable(),
  indicator: z.string().nullable(),
  ref: z.string(),
  text: z.string(),
  kind: z.enum(["metric", "emissions", "scope3", "text"]),
  core: z.number().int().nullable(),
  voluntary: z.boolean(),
  state: z.enum(BRSR_STATES),
  source: z.string(),
  values: z.array(brsrValueSchema).optional(),
  answer: brsrAnswerSchema.nullable().optional(),
  message: z.string().optional(),
});
export type BrsrQuestion = z.infer<typeof brsrQuestionSchema>;
export const brsrSchema = z.object({
  fy: z.string(),
  sections: z.array(
    z.object({
      key: z.string(),
      title: z.string(),
      questions: z.array(brsrQuestionSchema),
      answered: z.number().int(),
      approved: z.number().int(),
    }),
  ),
  principles: z.record(z.string(), z.string()),
  counts: z.record(z.string(), z.number().int()),
  total: z.number().int(),
  answered_pct: z.number(),
  approved_pct: z.number(),
  core: z.array(z.object({ key: z.string(), attribute: z.string(), questions: z.number().int(), approved: z.number().int() })),
});
export type Brsr = z.infer<typeof brsrSchema>;
export const brsrAnswerOutSchema = brsrAnswerSchema;
export const brsrCopySchema = z.object({ copied: z.array(z.string()), message: z.string() });

/** Act (GET /companies/{id}/act). Every number is the company's own; credits never reduce gross. */
export const LEVER_KEYS = ["energy_efficiency", "renewable_electricity", "fuel_switch", "process", "supply_chain", "other"] as const;
export const PROJECT_STATUS = ["idea", "planned", "in_progress", "done", "dropped"] as const;
const progressSchema = z.object({
  status: z.enum(["on_track", "off_track", "no_data"]),
  message: z.string().optional(),
  year: z.number().int().optional(),
  actual_tco2e: z.number().optional(),
  expected_tco2e: z.number().optional(),
  gap_tco2e: z.number().optional(),
  target_tco2e: z.number().optional(),
  still_to_cut_tco2e: z.number().optional(),
});
const projectSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  lever: z.string(),
  scope: z.number().int(),
  status: z.enum(PROJECT_STATUS),
  start_fy: z.string().nullable(),
  expected_tco2e_per_year: z.number(),
  capex_inr: z.number().nullable(),
  annual_saving_inr: z.number().nullable(),
  life_years: z.number().int().nullable(),
  owner: z.string().nullable(),
  note: z.string().nullable(),
  cost_inr_per_tco2e: z.number().nullable().optional(),
});
export type Project = z.infer<typeof projectSchema>;
const creditSchema = z.object({
  id: z.number().int(),
  registry: z.string(),
  project_name: z.string(),
  serial: z.string().nullable(),
  credit_type: z.enum(["avoidance", "removal"]),
  vintage: z.number().int(),
  quantity_tco2e: z.number(),
  status: z.enum(["held", "retired"]),
  retired_fy: z.string().nullable(),
});
export const actSchema = z.object({
  fy: z.string(),
  levers: z.record(z.string(), z.string()),
  targets: z.array(
    z.object({
      id: z.number().int(),
      name: z.string(),
      base_fy: z.string(),
      base_tco2e: z.number(),
      target_year: z.number().int(),
      reduction_pct: z.number(),
      detail: z.object({ scope: z.enum(["s12", "s3"]), kind: z.string(), sbti_status: z.string(), note: z.string().nullable() }),
      progress: progressSchema,
    }),
  ),
  projects: z.object({
    projects: z.array(projectSchema),
    by_status: z.record(z.string(), z.number()),
    committed_tco2e_per_year: z.number(),
    still_to_cut_tco2e: z.number().optional(),
    covered_pct: z.number().optional(),
  }),
  credits: z.object({
    gross_tco2e: z.number().nullable(),
    retired_tco2e: z.number(),
    retired_removals_tco2e: z.number(),
    held_tco2e: z.number(),
    retired_vs_gross_pct: z.number().nullable(),
    message: z.string(),
    items: z.array(creditSchema),
  }),
});
export type Act = z.infer<typeof actSchema>;
export const projectInputSchema = z.object({
  name: z.string().trim().min(2, "Give the project a name").max(200),
  lever: z.enum(LEVER_KEYS),
  scope: z.coerce.number().int().min(1).max(3),
  status: z.enum(PROJECT_STATUS),
  start_fy: fySchema.nullable(),
  expected_tco2e_per_year: z.coerce.number().min(0, "Expected saving cannot be negative"),
  capex_inr: z.number().min(0).nullable(),
  annual_saving_inr: z.number().min(0).nullable(),
  life_years: z.number().int().min(1).max(50).nullable(),
  owner: z.string().max(200).nullable(),
  note: z.string().max(2000).nullable(),
});
export type ProjectInput = z.infer<typeof projectInputSchema>;
export const creditInputSchema = z.object({
  registry: z.string().trim().min(2, "Name the registry").max(100),
  project_name: z.string().trim().min(2, "Name the project").max(200),
  serial: z.string().max(200).nullable(),
  credit_type: z.enum(["avoidance", "removal"]),
  vintage: z.coerce.number().int().min(2000).max(2100),
  quantity_tco2e: z.coerce.number().positive("Quantity must be above zero"),
  status: z.enum(["held", "retired"]),
  retired_fy: fySchema.nullable(),
  source_document_id: z.number().int().nullable(),
});
export type CreditInput = z.infer<typeof creditInputSchema>;

/** Insights. */
export const sdgSchema = z.object({
  fy: z.string(),
  note: z.string(),
  goals: z.array(
    z.object({
      goal: z.number().int(),
      title: z.string(),
      reported: z.number().int(),
      linked: z.number().int(),
      metrics: z.array(z.object({ metric_code: z.string(), label: z.string(), unit: z.string(), value: z.number().nullable() })),
    }),
  ),
});
export type Sdg = z.infer<typeof sdgSchema>;

export const materialitySchema = z.object({
  fy: z.string(),
  threshold: z.number().int().nullable(),
  scored: z.number().int(),
  total: z.number().int(),
  material: z.array(z.string()),
  message: z.string().nullable(),
  topics: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      pillar: z.string(),
      gri: z.string(),
      sdg: z.array(z.number().int()),
      impact: z.number().int().nullable(),
      financial: z.number().int().nullable(),
      rationale: z.string().nullable(),
      material: z.boolean().nullable(),
      basis: z.array(z.string()),
    }),
  ),
});
export type Materiality = z.infer<typeof materialitySchema>;
export type MaterialityInput = {
  fy: string;
  threshold: number | null;
  topics: { topic_key: string; impact: number; financial: number; rationale: string | null }[];
};

const footprintSchema = z.object({
  lines: z.array(
    z.object({
      id: z.number().int(),
      description: z.string(),
      factor_key: z.string(),
      quantity_per_unit: z.number(),
      factor_unit: z.string().nullable().optional(),
      tco2e_per_unit: z.number().nullable(),
    }),
  ),
  materials_kgco2e_per_unit: z.number(),
  own_operations_kgco2e_per_unit: z.number().nullable(),
  total_kgco2e_per_unit: z.number().nullable(),
  complete: z.boolean(),
  missing: z.array(z.string()),
  boundary: z.string(),
});
export const productsSchema = z.object({
  products: z.array(
    z.object({
      id: z.number().int(),
      name: z.string(),
      unit: z.string(),
      fy: z.string(),
      annual_output: z.number(),
      allocation_pct: z.number(),
      footprint: footprintSchema,
    }),
  ),
  factors: z.array(z.object({ key: z.string(), label: z.string(), unit: z.string().nullable(), method: z.string().nullable() })),
});
export type Products = z.infer<typeof productsSchema>;

/** ESG consulting firms. */
export const firmRoleSchema = z.enum(["partner", "consultant"]);
export type FirmRole = z.infer<typeof firmRoleSchema>;
export const myFirmSchema = z.object({
  firm: z.object({ id: z.number().int(), name: z.string() }).nullable(),
  role: firmRoleSchema.nullable(),
  team: z.array(z.object({ user_id: z.number().int(), email: z.string(), name: z.string(), role: firmRoleSchema })),
  services: z.record(z.string(), z.string()),
});
export type MyFirm = z.infer<typeof myFirmSchema>;
const healthLevel = z.enum(["red", "amber", "green", "done"]);
export const portfolioSchema = z.object({
  firm: z.object({ id: z.number().int(), name: z.string() }),
  fy: z.string(),
  today: z.string(),
  summary: z.object({
    clients: z.number().int(),
    red: z.number().int(),
    amber: z.number().int(),
    green: z.number().int(),
    done: z.number().int(),
    waiting_approval: z.number().int(),
    due_30_days: z.number().int(),
  }),
  clients: z.array(
    z.object({
      company_id: z.number().int(),
      name: z.string(),
      sector: z.string(),
      service: z.string(),
      service_label: z.string(),
      deadline: z.string().nullable(),
      lead: z.string().nullable(),
      steps: z.record(z.string(), z.object({ done: z.boolean(), pct: z.number().nullable().optional() })),
      waiting_approval: z.number().int(),
      overdue_tasks: z.number().int(),
      required_missing: z.number().int(),
      evidence_pct: z.number().nullable(),
      values: z.number().int(),
      health: z.object({ level: healthLevel, days_left: z.number().int().nullable(), reason: z.string() }),
    }),
  ),
});
export type Portfolio = z.infer<typeof portfolioSchema>;
export type ClientInput = {
  name: string;
  sector: string;
  state?: string;
  listed: boolean;
  service: string;
  deadline: string | null;
  lead_email: string | null;
  contact_email?: string;
  contact_name?: string;
  contact_password?: string;
  contact_role?: Role;
};

/** Published factor packs that the platform admin can load into Settings in one step. */
export const factorLibrarySchema = z.object({
  note: z.string(),
  packs: z.record(
    z.string(),
    z.object({
      label: z.string(),
      factors: z.array(
        z.object({
          metric_code: z.string(),
          label: z.string(),
          unit: z.string(),
          value: z.number(),
          year: z.number().int(),
          source: z.string(),
          how: z.string(),
          in_settings: z.object({ value: z.number(), source: z.string() }).passthrough().nullable(),
        }),
      ),
      not_included: z.array(z.object({ metric_code: z.string(), label: z.string(), why: z.string() })),
    }),
  ),
});
export type FactorLibrary = z.infer<typeof factorLibrarySchema>;
