/**
 * The company menu: five jobs (Collect, Review, Insights, Act, Report) plus Home and Settings.
 * Pages from switched-off modules are hidden; a person only sees what their role can use.
 */
import { ROLE_RANK as RANK } from "./roles";
import type { Role } from "./schemas";

export type NavItem = { href: string; label: string; module?: string; minRole?: Role; advanced?: boolean };
export type NavGroup = { key: string; label: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  { key: "home", label: "Home", items: [{ href: "", label: "Home" }] },
  {
    key: "collect",
    label: "Collect",
    items: [
      { href: "/tasks", label: "My tasks" },
      { href: "/data", label: "Data entry" },
      { href: "/monthly", label: "Monthly data" },
      { href: "/assistant", label: "Read bills & ask AI", minRole: "data_entry" },
      { href: "/suppliers", label: "Suppliers", module: "suppliers", advanced: true },
    ],
  },
  {
    key: "review",
    label: "Review",
    items: [
      { href: "/approvals", label: "Approvals" },
      { href: "/evidence", label: "Evidence" },
      { href: "/audit", label: "Audit trail", advanced: true },
    ],
  },
  {
    key: "insights",
    label: "Insights",
    items: [
      { href: "/scope3", label: "Scope 3 (value chain)", module: "scope3" },
      { href: "/materiality", label: "Materiality" },
      { href: "/products", label: "Product footprints" },
      { href: "/sdg", label: "SDGs" },
    ],
  },
  {
    key: "act",
    label: "Act",
    items: [
      { href: "/act", label: "Targets, projects & credits", module: "act" },
      { href: "/scenarios", label: "Scenarios", module: "act" },
    ],
  },
  {
    key: "report",
    label: "Report",
    items: [
      { href: "/brsr", label: "BRSR workbook" },
      { href: "/reports", label: "Downloads" },
    ],
  },
  {
    key: "settings",
    label: "Settings",
    items: [
      { href: "/setup", label: "Company setup" },
      { href: "/sites", label: "Sites" },
      { href: "/team", label: "Team" },
    ],
  },
];

/** Groups hidden in simple mode: a first-time company sees only Collect, Review and Report. */
export const ADVANCED_GROUPS = ["insights", "act"];

/** The menu for this person: modules switched off, pages above their role and (in simple mode) advanced pages are left out. */
export function visibleNav(modules: string[], role: Role | null, simple = false): NavGroup[] {
  const rank = role ? RANK[role] : 0;
  return NAV.filter((g) => !(simple && ADVANCED_GROUPS.includes(g.key)))
    .map((g) => ({
      ...g,
      items: g.items.filter(
        (i) =>
          (!i.module || modules.includes(i.module)) &&
          (!i.minRole || rank >= RANK[i.minRole]) &&
          !(simple && i.advanced),
      ),
    }))
    .filter((g) => g.items.length > 0);
}

/** Which group and item a path belongs to (e.g. "/companies/3/evidence" -> review). */
export function activeOf(path: string, base: string): { group: string; item: string } {
  const rest = path.startsWith(base) ? path.slice(base.length) : path;
  if (rest === "" || rest === "/") return { group: "home", item: "" };
  for (const g of NAV) {
    for (const i of g.items) {
      if (i.href && (rest === i.href || rest.startsWith(i.href + "/"))) return { group: g.key, item: i.href };
    }
  }
  return { group: "home", item: "" };
}

/** Where Home's "next step" button goes. */
export const NEXT_STEP_HREF: Record<string, string> = {
  setup: "/setup",
  sites: "/sites",
  data: "/data",
  tasks: "/tasks",
  approvals: "/approvals",
  checks: "/data",
  evidence: "/evidence",
  reports: "/reports",
  dashboard: "#numbers",
};
