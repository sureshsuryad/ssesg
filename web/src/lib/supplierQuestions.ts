/** The supplier questionnaire, as the API's SupplierResponseIn defines it. */
export const SUPPLIER_QUESTIONS = {
  scope1_tco2e: { label: "Your Scope 1 emissions last year", unit: "tCO2e", kind: "number" },
  scope2_tco2e: { label: "Your Scope 2 emissions last year", unit: "tCO2e", kind: "number" },
  allocated_tco2e: {
    label: "Emissions of the goods and services you supplied to us last year",
    unit: "tCO2e",
    kind: "number",
  },
  renewable_share_pct: { label: "Share of your electricity from renewable sources", unit: "%", kind: "percent" },
  women_workforce_pct: { label: "Women in your workforce", unit: "%", kind: "percent" },
  has_ethics_policy: { label: "Do you have a written ethics / anti-bribery policy?", unit: "", kind: "bool" },
  has_human_rights_policy: { label: "Do you have a written human rights policy?", unit: "", kind: "bool" },
} as const;
export type SupplierQuestion = keyof typeof SUPPLIER_QUESTIONS;
