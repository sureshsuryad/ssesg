/** Display helpers. Formatting only: no ESG calculations live here. */

export const NOT_REPORTED = "Not reported";
const CRORE = 1e7;

function num(value: number, decimals: number): string {
  return value.toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/** 7299.7 -> "7,299.7" (Indian digit grouping); null -> "Not reported". */
export function formatNumber(
  value: number | null | undefined,
  decimals = 1,
): string {
  return value == null ? NOT_REPORTED : num(value, decimals);
}

export function formatPct(value: number | null | undefined, decimals = 1): string {
  return value == null ? NOT_REPORTED : `${num(value, decimals)}%`;
}

/** Rupees -> "INR 475.00 crore". */
export function formatInrCrore(value: number | null | undefined): string {
  return value == null ? NOT_REPORTED : `INR ${num(value / CRORE, 2)} crore`;
}

export type Delta = {
  text: string;
  direction: "down" | "up" | "flat";
};

/** Percentage change between two values the API returned, for display. */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return ((current - previous) / previous) * 100;
}

/** -9.66 -> { text: "9.7% lower", direction: "down" } */
export function describeChange(pct: number | null): Delta | null {
  if (pct == null) return null;
  const rounded = Math.round(pct * 10) / 10;
  if (rounded === 0) return { text: "No change", direction: "flat" };
  return {
    text: `${num(Math.abs(rounded), 1)}% ${rounded < 0 ? "lower" : "higher"}`,
    direction: rounded < 0 ? "down" : "up",
  };
}

/** Readable framework names for API keys like BRSR_CORE. */
const FRAMEWORK_LABELS: Record<string, string> = {
  BRSR: "BRSR",
  BRSR_CORE: "BRSR Core",
  GRI: "GRI",
  TCFD_IFRS_S2: "TCFD / IFRS S2",
};
export function frameworkLabel(key: string): string {
  return FRAMEWORK_LABELS[key] ?? key.replaceAll("_", " ");
}

export const PILLAR_NAMES = {
  E: "Environment",
  S: "Social",
  G: "Governance",
} as const;

export const ROLE_LABELS = {
  auditor: "Auditor / assessor",
  viewer: "Viewer",
  data_entry: "Data entry",
  approver: "Approver",
  admin: "Admin",
} as const;

export const ROLE_HELP = {
  auditor: "Reads data, evidence, reports and the audit trail (for assurance or a BRSR Core assessment)",
  viewer: "Can see the company's data and reports",
  data_entry: "Can also enter data and submit it for approval",
  approver: "Can also approve or reject data (never their own)",
  admin: "Can also manage targets, sites and the team",
} as const;

export const STATUS_LABELS = {
  draft: "Draft",
  submitted: "Waiting for approval",
  approved: "Approved",
  rejected: "Rejected",
} as const;

/** The Indian financial year (April to March) a date falls in: 7 Dec 2026 -> FY2026-27. */
export function fyOf(date: Date): string {
  const start = date.getMonth() >= 3 ? date.getFullYear() : date.getFullYear() - 1;
  return `FY${start}-${String(start + 1).slice(-2)}`;
}

/** Years a person may enter data for: the ones with data plus the last five financial years. */
export function selectableYears(existing: string[], today: Date = new Date()): string[] {
  const current = Number(fyOf(today).slice(2, 6));
  const recent = Array.from({ length: 5 }, (_, i) => {
    const start = current - i;
    return `FY${start}-${String(start + 1).slice(-2)}`;
  });
  return [...new Set([...existing, ...recent])].sort();
}

/** The most recent year that has data, or the last completed financial year if none has. */
export function defaultYear(existing: string[], today: Date = new Date()): string {
  if (existing.length) return existing[existing.length - 1];
  const start = Number(fyOf(today).slice(2, 6)) - 1;
  return `FY${start}-${String(start + 1).slice(-2)}`;
}

/** A reference value (e.g. an emission factor) exactly as entered: 2.68, 0.727, 1,850. */
export function formatFactor(value: number | null | undefined): string {
  return value == null ? NOT_REPORTED : value.toLocaleString("en-IN", { maximumFractionDigits: 6 });
}

/** FY2025-26 -> FY2024-25 */
export function previousFy(fy: string): string {
  const start = Number(fy.slice(2, 6)) - 1;
  return `FY${start}-${String(start + 1).slice(-2)}`;
}

export const PERIOD_LABELS = {
  apr_mar: "April to March (India financial year)",
  jan_dec: "January to December (calendar year)",
} as const;

export const BOUNDARY_LABELS = {
  operational_control: "Operational control",
  financial_control: "Financial control",
  equity_share: "Equity share",
} as const;

export const MODULE_HELP: Record<string, string> = {
  scope3: "Value-chain emissions in 15 categories",
  suppliers: "Questionnaires sent to suppliers by secret link",
  act: "Climate scenarios, what-if levers and net-zero targets",
  ai: "Reading bills with AI and asking questions about your data",
};
