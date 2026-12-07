import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

import { errorMessage } from "@/lib/api";
import { defaultYear, fyOf, selectableYears } from "@/lib/format";
import { scenarioResultSchema, userSchema, valuesSchema } from "@/lib/schemas";

describe("financial years", () => {
  it("knows the Indian financial year runs April to March", () => {
    expect(fyOf(new Date(2026, 11, 7))).toBe("FY2026-27");
    expect(fyOf(new Date(2027, 2, 31))).toBe("FY2026-27");
    expect(fyOf(new Date(2027, 3, 1))).toBe("FY2027-28");
  });

  it("offers existing years plus the last five", () => {
    const years = selectableYears(["FY2019-20"], new Date(2026, 11, 7));
    expect(years).toEqual(["FY2019-20", "FY2022-23", "FY2023-24", "FY2024-25", "FY2025-26", "FY2026-27"]);
  });

  it("defaults to the latest year with data, else the last completed year", () => {
    expect(defaultYear(["FY2024-25", "FY2025-26"])).toBe("FY2025-26");
    expect(defaultYear([], new Date(2026, 11, 7))).toBe("FY2025-26");
  });
});

describe("API error messages", () => {
  it("passes plain messages through", () => {
    expect(errorMessage({ detail: "Wrong email or password" }, 401)).toBe("Wrong email or password");
  });

  it("turns validation errors into one sentence with the field name", () => {
    const body = { detail: [{ loc: ["body", "fy"], msg: "String should match pattern", type: "x" }] };
    expect(errorMessage(body, 422)).toBe("fy: String should match pattern");
  });

  it("falls back for unknown bodies", () => {
    expect(errorMessage(null, 500)).toBe("The API returned an error (500).");
  });
});

describe("new response schemas", () => {
  it("accepts a signed-in user", () => {
    const u = userSchema.parse({
      id: 1,
      email: "a@b.in",
      name: "A",
      is_admin: false,
      companies: [{ id: 2, name: "X", role: "approver" }],
    });
    expect(u.companies[0].role).toBe("approver");
  });

  it("rejects an unknown approval status", () => {
    const row = { id: 1, fy: "FY2025-26", metric_code: "E_DIESEL_L", value: 1, unit: "litre", site_id: null,
      source_document_id: null, entry_method: "manual", updated_by: "a@b.in" };
    expect(valuesSchema.safeParse([{ ...row, status: "approved" }]).success).toBe(true);
    expect(valuesSchema.safeParse([{ ...row, status: "deleted" }]).success).toBe(false);
  });

  it("parses scenario results", () => {
    const row = { year: 2030, emissions_tco2e: 1, carbon_price_inr_per_t: 2, carbon_cost_inr: 3,
      physical_risk_cost_inr: 4, total_climate_cost_inr: 7, pct_of_ebitda: null, saving_vs_no_action_inr: 0 };
    const r = scenarioResultSchema.parse({
      base_year_emissions_tco2e: 10, after_levers_tco2e: 9, annual_reduction_pct: 0, base_year: 2026,
      physical_risk_multiplier: 1.4, headline: "h", note: "n",
      scenarios: { net_zero_2050: { label: "NZ", type: "orderly", rows: [row], verify_inputs: true } },
    });
    expect(r.scenarios.net_zero_2050.rows[0].total_climate_cost_inr).toBe(7);
  });
});
