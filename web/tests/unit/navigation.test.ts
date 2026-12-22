import { describe, expect, it } from "vitest";

import { can } from "@/lib/roles";
import { activeOf, visibleNav } from "@/lib/navigation";
import { homeSchema, profileInputSchema } from "@/lib/schemas";

describe("company menu", () => {
  it("groups pages into the five jobs plus Home and Settings", () => {
    const all = visibleNav(["scope3", "suppliers", "act", "ai"], "admin").map((g) => g.label);
    expect(all).toEqual(["Home", "Collect", "Review", "Insights", "Act", "Report", "Settings"]);
  });

  it("hides switched-off modules and pages above the person's role", () => {
    const groups = visibleNav([], "auditor");
    const labels = groups.flatMap((g) => g.items.map((i) => i.label));
    expect(groups.map((g) => g.key)).not.toContain("act");
    expect(labels).not.toContain("Suppliers");
    expect(labels).not.toContain("Read bills & ask AI");
    expect(labels).toContain("Evidence");
  });

  it("finds the open job from the address", () => {
    expect(activeOf("/companies/3", "/companies/3")).toEqual({ group: "home", item: "" });
    expect(activeOf("/companies/3/evidence", "/companies/3").group).toBe("review");
    expect(activeOf("/companies/3/scenarios/x", "/companies/3")).toEqual({ group: "act", item: "/scenarios" });
    expect(activeOf("/companies/3/setup", "/companies/3").group).toBe("settings");
  });
});

describe("roles", () => {
  it("lets an auditor read like a viewer but not write", () => {
    expect(can("auditor", "viewer")).toBe(true);
    expect(can("auditor", "data_entry")).toBe(false);
    expect(can("approver", "data_entry")).toBe(true);
  });
});

describe("setup and home shapes", () => {
  it("checks setup input", () => {
    const ok = profileInputSchema.safeParse({
      country: "IN", currency: "INR", reporting_period: "apr_mar", base_year: null,
      boundary: "operational_control", modules: ["scope3"], simple: true,
    });
    expect(ok.success).toBe(true);
    const bad = profileInputSchema.safeParse({
      country: "India", currency: "INR", reporting_period: "apr_mar", base_year: "2024",
      boundary: "operational_control", modules: ["magic"],
    });
    expect(bad.success).toBe(false);
  });

  it("parses the home answer", () => {
    const step = { done: false, pct: null, detail: "x" };
    const parsed = homeSchema.parse({
      fy: "FY2025-26", role: "auditor",
      steps: { setup: step, collect: step, review: step, report: step },
      next: { key: "dashboard", title: "See the latest numbers", detail: "", action: "Open dashboard" },
      waiting: [], evidence_pct: null,
      profile: { country: "IN", currency: "INR", reporting_period: "apr_mar", base_year: null,
                 boundary: "operational_control", modules: [], setup_done: false },
    });
    expect(parsed.next.key).toBe("dashboard");
  });
});

describe("simple mode", () => {
  it("shows only Home, Collect, Review, Report and Settings", () => {
    const groups = visibleNav(["scope3", "suppliers", "act", "ai"], "admin", true);
    expect(groups.map((g) => g.key)).toEqual(["home", "collect", "review", "report", "settings"]);
    const labels = groups.flatMap((g) => g.items.map((i) => i.label));
    expect(labels).not.toContain("Suppliers");
    expect(labels).not.toContain("Audit trail");
    expect(labels).toContain("Approvals");
  });
  it("shows everything when switched off", () => {
    expect(visibleNav(["scope3", "act"], "admin", false).map((g) => g.key)).toContain("insights");
  });
});
