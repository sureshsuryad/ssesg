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
