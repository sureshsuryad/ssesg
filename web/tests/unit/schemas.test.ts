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

import scope3 from "../fixtures/scope3.json";
import scope3Categories from "../fixtures/scope3_categories.json";
import scope3Entries from "../fixtures/scope3_entries.json";
import { scope3CategoriesSchema, scope3EntriesSchema, scope3SummarySchema } from "@/lib/schemas";

describe("Scope 3 response schemas", () => {
  it("parse the real 15-category structure", () => {
    const s = scope3CategoriesSchema.parse(scope3Categories);
    expect(s.categories.map((c) => c.category)).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));
    expect(s.methods.map((m) => m.method).sort()).toEqual(["activity", "spend", "supplier"]);
  });

  it("parse a real Scope 3 summary and its entries", () => {
    const s = scope3SummarySchema.parse(scope3);
    expect(s.total_tco2e).toBe(37.5);
    expect(s.complete).toBe(true);
    expect(s.categories.find((c) => c.category === 4)?.tco2e).toBe(20);
    expect(s.categories_not_reported).toHaveLength(13);
    expect(s.method_mix.find((m) => m.method === "spend")?.share_pct).toBe(13.3);
    const entries = scope3EntriesSchema.parse(scope3Entries);
    expect(entries).toHaveLength(3);
    expect(entries.every((e) => e.status === "draft")).toBe(true);
  });

  it("read Scope 3 factors from settings", () => {
    const s = settingsSchema.parse(settings);
    expect(s.scope3_factors.road_freight_tkm.unit).toBe("tonne-km");
    expect(settingsSchema.parse({ ...settings, scope3_factors: undefined }).scope3_factors).toEqual({});
  });
});
