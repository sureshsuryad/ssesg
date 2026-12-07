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

const gapSchema = z.object({
  kpi: z.string(),
  label: z.string(),
  pillar: z.enum(["E", "S", "G"]),
  potential_points: z.number(),
  missing_data: z.boolean(),
  action: z.string(),
});
export type Gap = z.infer<typeof gapSchema>;

const emissionsSummarySchema = z.object({
  scope1_tco2e: z.number(),
  scope2_location_tco2e: z.number(),
  scope2_market_tco2e: z.number(),
  total_tco2e: z.number(),
  intensity_t_per_inr_crore: z.number().nullable(),
  intensity_t_per_employee: z.number().nullable(),
  renewable_share_pct: z.number().nullable(),
  method: z.string(),
  scope2_market_note: z.string(),
});

const emissionLineSchema = z.object({
  metric: z.string(),
  quantity: z.number(),
  factor: z.number(),
  factor_unit: z.string(),
  scope: z.number().int(),
  tco2e: z.number(),
  source: z.string(),
  verify: z.boolean(),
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
});
export type Dashboard = z.infer<typeof dashboardSchema>;

/** Financial year as the API stores it, e.g. FY2025-26. */
export const fySchema = z.string().regex(/^FY20\d{2}-\d{2}$/);
