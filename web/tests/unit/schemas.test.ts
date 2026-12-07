import { describe, expect, it } from "vitest";

import companies from "../fixtures/companies.json";
import dashboard from "../fixtures/dashboard.json";
import emissions from "../fixtures/emissions.json";
import {
  companiesSchema,
  dashboardSchema,
  emissionsSchema,
  fySchema,
} from "@/lib/schemas";

// Fixtures are real responses from the backend's demo company (scripts/seed_demo.py).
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
    expect(e.lines.some((l) => l.verify)).toBe(true);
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
