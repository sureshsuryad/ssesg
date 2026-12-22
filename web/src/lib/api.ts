import "server-only";

import { redirect } from "next/navigation";
import { z } from "zod";

import {
  aiStatusSchema,
  auditSchema,
  claimSchema,
  companiesSchema,
  companySchema,
  copilotSchema,
  copyPreviousSchema,
  dashboardSchema,
  documentSchema,
  draftSchema,
  evidenceQualitySchema,
  evidenceSchema,
  emissionsSchema,
  frameworksSchema,
  extractSchema,
  factorMetricsSchema,
  healthSchema,
  importResultSchema,
  kpisSchema,
  invitedSupplierSchema,
  memberSchema,
  membersSchema,
  metricsSchema,
  myRoleSchema,
  profileSchema,
  homeSchema,
  factorLibrarySchema,
  myFirmSchema,
  portfolioSchema,
  type ClientInput,
  type FirmRole,
  sdgSchema,
  materialitySchema,
  productsSchema,
  type MaterialityInput,
  actSchema,
  type ProjectInput,
  type CreditInput,
  brsrSchema,
  brsrAnswerOutSchema,
  brsrCopySchema,
  monthlySchema,
  rollupResultSchema,
  ownersSchema,
  ownerSchema,
  tasksSchema,
  type MonthlyInput,
  type OwnerInput,
  type ProfileInput,
  portalSchema,
  type Role,
  scenarioResultSchema,
  type ScenarioSettings,
  type Scope3Factor,
  type Scope3Method,
  type SectorSettings,
  sessionSchema,
  settingsSchema,
  scope3CategoriesSchema,
  scope3EntriesSchema,
  scope3EntrySchema,
  scope3SummarySchema,
  setupStatusSchema,
  siteSchema,
  sitesSchema,
  supplierSummarySchema,
  suppliersSchema,
  targetsSchema,
  userSchema,
  valueSchema,
  valuesSchema,
  verifySchema,
  yearsSchema,
} from "./schemas";
import { getToken } from "./session";

/** Thrown when the API answers 404, so pages can show "not found". */
export class NotFoundError extends Error {}

/** Thrown when the API cannot be reached or returns something unexpected. */
export class ApiError extends Error {}

/** The API refused a request (403, 409, 422, ...). `message` is safe to show to the person. */
export class ApiRequestError extends ApiError {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** The API address from API_URL, checked so a typo gives a clear error. */
export function baseUrl(raw: string | undefined = process.env.API_URL): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed && process.env.VERCEL) {
    throw new ApiError(
      "API_URL is not set for this deployment. Add it in Vercel (Settings > Environment Variables), then redeploy.",
    );
  }
  const value = trimmed || "http://localhost:8000";
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ApiError(
      "API_URL is not a valid web address. It should look like https://esg-compass-api.onrender.com",
    );
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ApiError("API_URL must start with http:// or https://");
  }
  return url.origin + url.pathname.replace(/\/+$/, "");
}

const validationItemSchema = z.object({
  loc: z.array(z.union([z.string(), z.number()])).optional(),
  msg: z.string(),
});
const errorBodySchema = z.object({
  detail: z.union([
    z.string(),
    z.array(validationItemSchema),
    z.object({
      message: z.string(),
      errors: z.array(z.union([z.object({ row: z.number(), error: z.string() }), z.string()])).optional(),
    }),
  ]),
});

/** Turns FastAPI's error body into one readable sentence. */
export function errorMessage(body: unknown, status: number): string {
  const parsed = errorBodySchema.safeParse(body);
  if (!parsed.success) return `The API returned an error (${status}).`;
  const { detail } = parsed.data;
  if (typeof detail === "string") return detail;
  if (!Array.isArray(detail)) {
    const rows = (detail.errors ?? []).slice(0, 5).map((e) => (typeof e === "string" ? e : `row ${e.row}: ${e.error}`));
    return [detail.message, ...rows].join(" ");
  }
  return detail
    .map((d) => {
      const field = (d.loc ?? []).filter((p) => p !== "body").join(" › ");
      return field ? `${field}: ${d.msg}` : d.msg;
    })
    .join("; ");
}

type Method = "GET" | "POST" | "PUT" | "DELETE";

async function send(method: Method, path: string, body?: unknown): Promise<Response> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (process.env.API_KEY) headers["X-API-Key"] = process.env.API_KEY;
  const token = await getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const isForm = body instanceof FormData;
  if (body !== undefined && !isForm) headers["Content-Type"] = "application/json";

  const base = baseUrl();
  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
      cache: "no-store",
    });
  } catch (e) {
    const reason = e instanceof Error ? (e.cause ?? e.message) : e;
    throw new ApiError(
      `Cannot reach the ESG Compass API at ${base} (${String(reason)}). Check API_URL and that the backend is running.`,
    );
  }
  if (res.status === 401) {
    const message = errorMessage(await res.json().catch(() => null), 401);
    if (message.includes("X-API-Key")) {
      throw new ApiError("The API refused the key (401). Check that API_KEY matches the backend.");
    }
    // Signed in, but the token has expired or the server restarted with a new secret.
    if (token) redirect("/auth/expired");
    // Not signed in: every page except sign-in, sign-up and the supplier link needs an account.
    if (path !== "/auth/login" && path !== "/auth/register") redirect("/login");
    throw new ApiRequestError(401, message);
  }
  return res;
}

async function call<T>(method: Method, path: string, schema: z.ZodType<T>, body?: unknown): Promise<T> {
  const res = await send(method, path, body);
  if (res.status === 404 && method === "GET") throw new NotFoundError(path);
  if (!res.ok) {
    if (res.status >= 500) throw new ApiError(`The API had a problem (${res.status}). Please try again.`);
    throw new ApiRequestError(res.status, errorMessage(await res.json().catch(() => null), res.status));
  }
  const parsed = schema.safeParse(res.status === 204 ? null : await res.json());
  if (!parsed.success) {
    throw new ApiError(`Unexpected response from ${path}: ${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}

const get = <T>(path: string, schema: z.ZodType<T>) => call("GET", path, schema);
const nothing = z.null();
const fyQuery = (fy: string) => `?fy=${encodeURIComponent(fy)}`;
const c = (id: number) => `/companies/${id}`;

export type ValueInput = { metric_code: string; value: number };
export type Levers = {
  renewable_share_pct?: number;
  efficiency_gain_pct: number;
  fuel_to_electric_pct: number;
  /** kWh of electricity that replaces one litre of diesel; needed when fuel_to_electric_pct > 0. */
  kwh_per_litre_replaced?: number;
};
export type FactorInput = { metric_code: string; value: number; source: string; year: number };
export type Scope3FactorInput = Scope3Factor & { key: string };
export type Scope3EntryInput = {
  fy: string;
  category: number;
  method: Scope3Method;
  description: string;
  quantity: number;
  factor_key?: string;
  note?: string;
};
export type SiteInput = { name: string; city?: string; state?: string; hazards: string[] };

export const api = {
  health: () => get("/health", healthSchema),

  // Sign-in
  login: (email: string, password: string) =>
    call("POST", "/auth/login", sessionSchema, { email, password }),
  register: (name: string, email: string, password: string) =>
    call("POST", "/auth/register", sessionSchema, { name, email, password }),
  me: () => get("/auth/me", userSchema),
  factorLibrary: () => get("/settings/factor-library", factorLibrarySchema),
  applyFactorPack: (pack: string, overwrite: boolean) =>
    call("POST", `/settings/factor-library/${pack}/apply`,
      z.object({ applied: z.array(z.string()), kept_yours: z.array(z.string()) }), { overwrite }),
  myFirm: () => get("/firms/mine", myFirmSchema),
  createFirm: (name: string) => call("POST", "/firms", myFirmSchema, { name }),
  addFirmMember: (firmId: number, body: { email: string; role: FirmRole; name?: string; password?: string }) =>
    call("POST", `/firms/${firmId}/members`, z.unknown(), body),
  addClient: (firmId: number, body: ClientInput) =>
    call("POST", `/firms/${firmId}/clients`, z.object({ company_id: z.number().int(), name: z.string() }), body),
  updateEngagement: (firmId: number, companyId: number, body: { service: string; deadline: string | null; lead_email: string | null }) =>
    call("PUT", `/firms/${firmId}/clients/${companyId}`, z.unknown(), body),
  portfolio: (firmId: number, fy: string) => get(`/firms/${firmId}/portfolio?fy=${encodeURIComponent(fy)}`, portfolioSchema),

  // Companies
  companies: () => get("/companies", companiesSchema),
  company: (id: number) => get(c(id), companySchema),
  createCompany: (body: { name: string; sector: string; state?: string; cin?: string; listed: boolean }) =>
    call("POST", "/companies", companySchema, body),
  myRole: (id: number) => get(`${c(id)}/my-role`, myRoleSchema),
  profile: (id: number) => get(`${c(id)}/profile`, profileSchema),
  saveProfile: (id: number, body: ProfileInput) => call("PUT", `${c(id)}/profile`, profileSchema, body),
  monthly: (id: number, fy: string, siteId: number | null) =>
    get(`${c(id)}/monthly?fy=${encodeURIComponent(fy)}${siteId ? `&site_id=${siteId}` : ""}`, monthlySchema),
  saveMonthly: (id: number, body: MonthlyInput) => call("PUT", `${c(id)}/monthly`, z.unknown(), body),
  rollupMonthly: (id: number, body: { fy: string; site_id: number | null; metric_codes: string[] }) =>
    call("POST", `${c(id)}/monthly/rollup`, rollupResultSchema, body),
  owners: (id: number) => get(`${c(id)}/owners`, ownersSchema),
  setOwner: (id: number, body: OwnerInput) => call("PUT", `${c(id)}/owners`, ownerSchema, body),
  removeOwner: (id: number, ownerId: number) => call("DELETE", `${c(id)}/owners/${ownerId}`, z.unknown()),
  tasks: (id: number, fy: string, mine: boolean) =>
    get(`${c(id)}/tasks?fy=${encodeURIComponent(fy)}&mine=${mine}`, tasksSchema),
  brsr: (id: number, fy: string) => get(`${c(id)}/brsr?fy=${encodeURIComponent(fy)}`, brsrSchema),
  saveBrsrAnswer: (id: number, qid: string, body: { fy: string; text: string; owner_email?: string | null }) =>
    call("PUT", `${c(id)}/brsr/${encodeURIComponent(qid)}`, brsrAnswerOutSchema, body),
  brsrAction: (id: number, action: "submit" | "approve" | "reject", body: { fy: string; question_ids: string[]; comment?: string }) =>
    call("POST", `${c(id)}/brsr/answers/${action}`, z.array(brsrAnswerOutSchema), body),
  copyBrsr: (id: number, fy: string) => call("POST", `${c(id)}/brsr/copy-previous`, brsrCopySchema, { fy }),
  act: (id: number, fy: string) => get(`${c(id)}/act?fy=${encodeURIComponent(fy)}`, actSchema),
  setTargetDetail: (id: number, targetId: number, body: { scope: string; kind: string; sbti_status: string }) =>
    call("PUT", `${c(id)}/targets/${targetId}/detail`, z.unknown(), body),
  addProject: (id: number, body: ProjectInput) => call("POST", `${c(id)}/projects`, z.unknown(), body),
  addCredit: (id: number, body: CreditInput) => call("POST", `${c(id)}/credits`, z.unknown(), body),
  sdg: (id: number, fy: string) => get(`${c(id)}/sdg?fy=${encodeURIComponent(fy)}`, sdgSchema),
  materiality: (id: number, fy: string) => get(`${c(id)}/materiality?fy=${encodeURIComponent(fy)}`, materialitySchema),
  saveMateriality: (id: number, body: MaterialityInput) => call("PUT", `${c(id)}/materiality`, materialitySchema, body),
  products: (id: number) => get(`${c(id)}/products`, productsSchema),
  addProduct: (id: number, body: { name: string; unit: string; fy: string; annual_output: number; allocation_pct: number }) =>
    call("POST", `${c(id)}/products`, z.unknown(), body),
  addMaterial: (id: number, productId: number, body: { description: string; factor_key: string; quantity_per_unit: number }) =>
    call("POST", `${c(id)}/products/${productId}/materials`, z.unknown(), body),
  home: (id: number, fy: string) => get(`${c(id)}/home?fy=${encodeURIComponent(fy)}`, homeSchema),
  sites: (id: number) => get(`${c(id)}/sites`, sitesSchema),
  addSite: (id: number, body: SiteInput) => call("POST", `${c(id)}/sites`, siteSchema, body),

  // Settings (reference values; only the platform admin may change them)
  settings: () => get("/settings", settingsSchema),
  kpis: () => get("/settings/kpis", kpisSchema),
  factorMetrics: () => get("/settings/factor-metrics", factorMetricsSchema),
  setupStatus: (sector?: string) =>
    get(`/settings/status${sector ? `?sector=${encodeURIComponent(sector)}` : ""}`, setupStatusSchema),
  saveFactors: (factors: FactorInput[]) => call("PUT", "/settings/emission-factors", z.unknown(), factors),
  deleteFactor: (code: string) =>
    call("DELETE", `/settings/emission-factors/${encodeURIComponent(code)}`, z.unknown()),
  saveSector: (sector: string, body: SectorSettings) =>
    call("PUT", `/settings/sectors/${encodeURIComponent(sector)}`, z.unknown(), body),
  saveScenario: (key: string, body: ScenarioSettings) =>
    call("PUT", `/settings/scenarios/${encodeURIComponent(key)}`, z.unknown(), body),
  deleteScenario: (key: string) => call("DELETE", `/settings/scenarios/${encodeURIComponent(key)}`, z.unknown()),
  saveScope3Factor: (body: Scope3FactorInput) => call("PUT", "/settings/scope3-factors", z.unknown(), body),
  deleteScope3Factor: (key: string) =>
    call("DELETE", `/settings/scope3-factors/${encodeURIComponent(key)}`, z.unknown()),
  settingsAudit: (limit = 50) => get(`/audit/settings?limit=${limit}`, auditSchema),
  years: (id: number) => get(`${c(id)}/years`, yearsSchema),

  // Analytics
  dashboard: (id: number, fy: string) => get(`${c(id)}/dashboard${fyQuery(fy)}`, dashboardSchema),
  emissions: (id: number, fy: string) => get(`${c(id)}/emissions${fyQuery(fy)}`, emissionsSchema),
  frameworks: (id: number, fy: string) => get(`${c(id)}/frameworks${fyQuery(fy)}`, frameworksSchema),

  // Data entry and approvals
  metrics: () => get("/metrics", metricsSchema),
  values: (id: number, fy?: string) => get(`${c(id)}/values${fy ? fyQuery(fy) : ""}`, valuesSchema),
  saveValues: (id: number, fy: string, values: ValueInput[]) =>
    call("PUT", `${c(id)}/values`, valuesSchema, { fy, values }),
  changeStatus: (id: number, action: "submit" | "approve" | "reject", valueIds: number[], comment?: string) =>
    call("POST", `${c(id)}/values/${action}`, valuesSchema, { value_ids: valueIds, comment }),

  // Scenarios and targets
  scenarios: (id: number, fy: string, annualReductionPct: number, levers: Levers) =>
    call("POST", `${c(id)}/scenarios`, scenarioResultSchema, {
      fy,
      annual_reduction_pct: annualReductionPct,
      levers,
    }),
  targets: (id: number) => get(`${c(id)}/targets`, targetsSchema),
  addTarget: (id: number, body: { name: string; base_fy: string; target_year: number; reduction_pct: number }) =>
    call("POST", `${c(id)}/targets`, z.object({ id: z.number().int() }), body),
  deleteTarget: (id: number, targetId: number) => call("DELETE", `${c(id)}/targets/${targetId}`, nothing),

  // Scope 3 (value chain)
  scope3Categories: () => get("/scope3/categories", scope3CategoriesSchema),
  scope3: (id: number, fy: string) => get(`${c(id)}/scope3${fyQuery(fy)}`, scope3SummarySchema),
  scope3Entries: (id: number, fy: string) => get(`${c(id)}/scope3/entries${fyQuery(fy)}`, scope3EntriesSchema),
  addScope3Entry: (id: number, body: Scope3EntryInput) =>
    call("POST", `${c(id)}/scope3/entries`, scope3EntrySchema, body),
  deleteScope3Entry: (id: number, entryId: number) => call("DELETE", `${c(id)}/scope3/entries/${entryId}`, nothing),
  changeScope3Status: (id: number, action: "submit" | "approve" | "reject", entryIds: number[], comment?: string) =>
    call("POST", `${c(id)}/scope3/entries/${action}`, scope3EntriesSchema, { entry_ids: entryIds, comment }),
  supplierToScope3: (id: number, supplierId: number, fy: string, category: number) =>
    call("POST", `${c(id)}/suppliers/${supplierId}/scope3`, scope3EntrySchema, { fy, category }),

  // Team
  members: (id: number) => get(`${c(id)}/members`, membersSchema),
  addMember: (id: number, body: { email: string; role: Role; name?: string; password?: string }) =>
    call("POST", `${c(id)}/members`, memberSchema.extend({ new_account: z.boolean() }), body),
  changeRole: (id: number, userId: number, role: Role) =>
    call("PUT", `${c(id)}/members/${userId}`, z.object({ user_id: z.number(), role: z.string() }), { role }),
  removeMember: (id: number, userId: number) => call("DELETE", `${c(id)}/members/${userId}`, nothing),

  // Audit
  audit: (id: number, limit = 200) => get(`/audit?company_id=${id}&limit=${limit}`, auditSchema),
  verifyAudit: () => get("/audit/verify", verifySchema),

  // Suppliers
  suppliers: (id: number) => get(`${c(id)}/suppliers`, suppliersSchema),
  supplierSummary: (id: number) => get(`${c(id)}/suppliers/summary`, supplierSummarySchema),
  inviteSupplier: (id: number, body: { name: string; category: string; annual_spend_inr: number; is_msme: boolean }) =>
    call("POST", `${c(id)}/suppliers`, invitedSupplierSchema, body),
  portal: (token: string) => get(`/supplier-portal/${encodeURIComponent(token)}`, portalSchema),
  answerPortal: (token: string, body: Record<string, number | boolean>) =>
    call("POST", `/supplier-portal/${encodeURIComponent(token)}`, z.object({ message: z.string() }), body),

  // AI agents
  aiStatus: (id: number) => get(`${c(id)}/ai/status`, aiStatusSchema),
  copilot: (id: number, fy: string, question: string) =>
    call("POST", `${c(id)}/ai/copilot`, copilotSchema, { fy, question }),
  draft: (id: number, fy: string, section: string) =>
    call("POST", `${c(id)}/ai/draft`, draftSchema, { fy, section }),
  checkClaim: (id: number, fy: string, claim: string) =>
    call("POST", `${c(id)}/ai/check-claim`, claimSchema, { fy, claim }),
  addDocument: (id: number, filename: string, text: string) =>
    call("POST", `${c(id)}/documents`, documentSchema, { filename, text, doc_type: "other" }),
  extract: (id: number, documentId: number) =>
    call("POST", `${c(id)}/documents/${documentId}/extract`, extractSchema),
  applyExtracted: (id: number, documentId: number, fy: string, items: ValueInput[]) =>
    call("POST", `${c(id)}/documents/${documentId}/apply`, valuesSchema, { fy, items }),
  /** Upload a bill as evidence (PDF, photo, text). The original file and its SHA-256 are kept. */
  uploadDocument: (id: number, file: File) => {
    const form = new FormData();
    form.append("file", file, file.name);
    return call("POST", `${c(id)}/documents/upload`, evidenceSchema, form);
  },
  documents: (id: number) => get(`${c(id)}/documents`, z.array(evidenceSchema)),
  evidenceQuality: (id: number, fy: string) => get(`${c(id)}/evidence-quality${fyQuery(fy)}`, evidenceQualitySchema),
  /** Attach an uploaded bill to a value (null detaches it). The number does not change. */
  linkEvidence: (id: number, valueId: number, documentId: number | null) =>
    call("PUT", `${c(id)}/values/${valueId}/evidence`, valueSchema, { document_id: documentId }),

  // Faster data input
  importValues: (id: number, fy: string, file: File, dryRun: boolean) => {
    const form = new FormData();
    form.append("file", file, file.name);
    const q = new URLSearchParams({ fy, dry_run: dryRun ? "true" : "false" });
    return call("POST", `${c(id)}/import?${q}`, importResultSchema, form);
  },
  copyPreviousYear: (id: number, fy: string) =>
    call("POST", `${c(id)}/copy-previous-year`, copyPreviousSchema, { fy }),

  /** Raw response for file downloads (Word reports). */
  download: (path: string) => send("GET", path),
};
