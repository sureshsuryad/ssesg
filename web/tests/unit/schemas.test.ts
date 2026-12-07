import { describe, expect, it } from "vitest";

import companies from "../fixtures/companies.json";
import dashboard from "../fixtures/dashboard.json";
import emissions from "../fixtures/emissions.json";
import scenarios from "../fixtures/scenarios.json";
import settings from "../fixtures/settings.json";
import {
  companiesSchema,
  dashboardSchema,
  emissionsSchema,
  fySchema,
  scenarioResultSchema,
  settingsSchema,
} from "@/lib/schemas";

// Fixtures are real API responses for the backend's test company, with the test inputs of tests/conftest.py
// entered through the API (the product itself ships with no data).
describe("API response schemas", () => {
  it("parse a real dashboard response", () => {
    const d = dashboardSchema.parse(dashboard);
    expect(d.score.overall).toBe(66.6);
    expect(d.emissions.scope1_tco2e).toBe(829.4);
    expect(d.score.top_gaps).toHaveLength(5);
  });

  it("parse real companies and emissions responses", () => {
    expect(companiesSchema.parse(companies)[0].sector).toBe("manufacturing");
    const e = emissionsSchema.parse(emissions);
    expect(e.total_tco2e).toBe(8080.56);
    expect(e.complete).toBe(true);
    expect(e.lines.every((l) => l.source !== null && l.factor_year !== null)).toBe(true);
  });

  it("parse real settings and scenario responses", () => {
    const s = settingsSchema.parse(settings);
    expect(s.emission_factors.E_ELEC_GRID_KWH.value).toBe(0.727);
    expect(s.sectors.manufacturing.weights.E).toBe(0.45);
    const r = scenarioResultSchema.parse(scenarios);
    expect(Object.keys(r.scenarios).sort()).toEqual(["hot_house", "orderly"]);
  });

  it("parse an unconfigured dashboard: no score and incomplete emissions", () => {
    const d = {
      ...dashboard,
      score: { ...dashboard.score, overall: null, band: null, configured: false, message: "Add weights in Settings." },
      emissions: {
        ...dashboard.emissions,
        complete: false,
        missing_factors: [{ metric: "E_DIESEL_L", label: "Diesel" }],
      },
    };
    const parsed = dashboardSchema.parse(d);
    expect(parsed.score.configured).toBe(false);
    expect(parsed.emissions.missing_factors[0].label).toBe("Diesel");
  });

  it("accept missing values as null", () => {
    const empty = structuredClone(dashboard) as Record<string, unknown> & {
      score: { overall: number | null; band: string | null };
    };
    empty.score.overall = null;
    empty.score.band = null;
    expect(dashboardSchema.parse(empty).score.overall).toBeNull();
  });

  it("reject a response with a changed shape", () => {
    const broken = { ...dashboard, emissions: { ...dashboard.emissions, scope1_tco2e: "829.4" } };
    expect(dashboardSchema.safeParse(broken).success).toBe(false);
  });

  it("validate financial years", () => {
    expect(fySchema.safeParse("FY2025-26").success).toBe(true);
    expect(fySchema.safeParse("2025").success).toBe(false);
  });
});
