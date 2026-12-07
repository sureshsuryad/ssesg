import type { Hazard } from "./schemas";

/** How many year rows the scenario form shows (blank rows are ignored). */
export const SCENARIO_YEAR_ROWS = 6;

export const HAZARD_LABELS: Record<Hazard, string> = {
  flood: "Flood",
  heat: "Heat stress",
  water_stress: "Water stress",
  cyclone: "Cyclone",
};

