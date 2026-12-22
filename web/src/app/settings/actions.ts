"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { actionError } from "@/lib/actionError";
import type { ActionState } from "@/lib/actionState";
import { api } from "@/lib/api";
import { HAZARDS, PILLARS, type ScenarioSettings, type SectorSettings } from "@/lib/schemas";
import { SCENARIO_YEAR_ROWS } from "@/lib/settingsForm";

const thisYear = new Date().getFullYear();
/** A number typed in a form; blank means "not entered". */
const optionalNumber = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z.coerce.number({ message: "Enter a number" }).finite().optional(),
);

const factorInput = z.object({
  metric_code: z.string().min(1),
  value: z.coerce.number({ message: "Enter the factor as a number" }).finite().min(0, "A factor cannot be negative"),
  source: z.string().trim().min(3, "Enter the source (at least 3 characters), e.g. CEA CO2 Baseline Database v20"),
  year: z.coerce.number().int().min(2000, "Enter the year of the source").max(thisYear + 1),
});

export async function saveFactor(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const f = factorInput.parse(Object.fromEntries(form));
    await api.saveFactors([f]);
    refresh();
    return { ok: true, message: "Saved." };
  } catch (e) {
    return actionError(e);
  }
}

export async function deleteFactor(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const { metric_code } = z.object({ metric_code: z.string().min(1) }).parse(Object.fromEntries(form));
    await api.deleteFactor(metric_code);
    refresh();
    return { ok: true, message: "Removed." };
  } catch (e) {
    return actionError(e);
  }
}

const sectorName = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, "Enter the sector name")
  .max(50)
  .regex(/^[a-z0-9 _-]+$/, "Use letters, numbers, spaces, - or _ in the sector name");

/** Reads the sector form: weights in percent, and worst / best / weight for each KPI that has any of them. */
export async function saveSector(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const raw = Object.fromEntries(form);
    const sector = sectorName.parse(raw.sector);
    const pct = (p: string) => optionalNumber.parse(raw[`weight_${p}`]);
    const [e, s, g] = PILLARS.map(pct);
    if (e === undefined || s === undefined || g === undefined) {
      return { ok: false, message: "Enter how much E, S and G count (in %). They must add up to 100." };
    }
    if (Math.abs(e + s + g - 100) > 0.1) {
      return { ok: false, message: `E + S + G must add up to 100%. They add up to ${e + s + g}%.` };
    }
    const kpiCodes = z.array(z.string()).parse(JSON.parse(String(raw.kpi_codes ?? "[]")));
    const benchmarks: SectorSettings["benchmarks"] = {};
    for (const code of kpiCodes) {
      const worst = optionalNumber.parse(raw[`${code}_worst`]);
      const best = optionalNumber.parse(raw[`${code}_best`]);
      const weight = optionalNumber.parse(raw[`${code}_weight`]);
      const given = [worst, best, weight].filter((v) => v !== undefined).length;
      if (given === 0) continue;
      const label = String(raw[`${code}_label`] ?? code);
      if (worst === undefined || best === undefined || weight === undefined) {
        return { ok: false, message: `${label}: enter worst, best and weight, or leave all three blank.` };
      }
      if (worst === best) return { ok: false, message: `${label}: worst and best must be different.` };
      if (weight <= 0) return { ok: false, message: `${label}: the weight must be above 0.` };
      benchmarks[code] = { worst, best, weight };
    }
    if (Object.keys(benchmarks).length === 0) {
      return { ok: false, message: "Enter worst, best and weight for at least one KPI." };
    }
    await api.saveSector(sector, { weights: { E: e / 100, S: s / 100, G: g / 100 }, benchmarks });
    refresh();
    const skipped = kpiCodes.length - Object.keys(benchmarks).length;
    return {
      ok: true,
      message: `Saved sector "${sector}".${skipped ? ` ${skipped} KPI(s) left blank are not scored.` : ""}`,
    };
  } catch (e) {
    return actionError(e);
  }
}

const scenarioKey = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, "Enter a short name for the scenario")
  .max(40)
  .regex(/^[a-z0-9_ -]+$/, "Use letters, numbers, spaces, - or _ in the short name")
  .transform((v) => v.replace(/[ -]+/g, "_"));

export async function saveScenario(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const raw = Object.fromEntries(form);
    const key = scenarioKey.parse(raw.key);
    const label = z.string().trim().min(3, "Enter the scenario's full name").max(100).parse(raw.label);
    const source = z
      .string()
      .trim()
      .min(3, "Enter where the numbers come from, e.g. NGFS Phase V, Net Zero 2050")
      .max(200)
      .parse(raw.source);
    const body: ScenarioSettings = {
      label,
      source,
      carbon_price_inr_per_t: {},
      grid_factor_change_pct: {},
      physical_risk_pct_revenue: {},
      hazard_uplift_pct: {},
    };
    for (let i = 0; i < SCENARIO_YEAR_ROWS; i++) {
      const year = optionalNumber.parse(raw[`year_${i}`]);
      const price = optionalNumber.parse(raw[`price_${i}`]);
      const grid = optionalNumber.parse(raw[`grid_${i}`]);
      const physical = optionalNumber.parse(raw[`physical_${i}`]);
      const given = [year, price, grid, physical].filter((v) => v !== undefined).length;
      if (given === 0) continue;
      if (year === undefined || price === undefined || grid === undefined || physical === undefined) {
        return {
          ok: false,
          message: `Row ${i + 1}: enter the year, carbon price, grid factor change and physical risk, or leave the row blank.`,
        };
      }
      if (!Number.isInteger(year) || year < 2020 || year > 2100) {
        return { ok: false, message: `Row ${i + 1}: the year must be between 2020 and 2100.` };
      }
      if (price < 0) return { ok: false, message: `Row ${i + 1}: the carbon price cannot be negative.` };
      if (grid < -100) return { ok: false, message: `Row ${i + 1}: the grid factor cannot fall by more than 100%.` };
      if (physical < 0) return { ok: false, message: `Row ${i + 1}: physical risk cannot be negative.` };
      const y = String(year);
      if (y in body.carbon_price_inr_per_t) return { ok: false, message: `${y} is entered twice.` };
      body.carbon_price_inr_per_t[y] = price;
      body.grid_factor_change_pct[y] = grid;
      body.physical_risk_pct_revenue[y] = physical;
    }
    if (Object.keys(body.carbon_price_inr_per_t).length === 0) {
      return { ok: false, message: "Enter at least one year with its carbon price, grid change and physical risk." };
    }
    for (const h of HAZARDS) {
      const v = optionalNumber.parse(raw[`hazard_${h}`]);
      if (v === undefined) continue;
      if (v < 0) return { ok: false, message: "Hazard uplifts cannot be negative." };
      body.hazard_uplift_pct[h] = v;
    }
    await api.saveScenario(key, body);
    refresh();
    return { ok: true, message: `Saved scenario "${label}".` };
  } catch (e) {
    return actionError(e);
  }
}

export async function deleteScenario(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const { key } = z.object({ key: z.string().min(1) }).parse(Object.fromEntries(form));
    await api.deleteScenario(key);
    refresh();
    return { ok: true, message: "Scenario removed." };
  } catch (e) {
    return actionError(e);
  }
}

const scope3FactorInput = z
  .object({
    key: z
      .string()
      .trim()
      .toLowerCase()
      .min(2, "Enter a short id, e.g. road_freight_tkm")
      .max(60)
      .regex(/^[a-z0-9_]+$/, "Use lower-case letters, numbers and _ in the id"),
    label: z.string().trim().min(3, "Enter a name, e.g. Road freight, diesel truck").max(120),
    method: z.enum(["activity", "spend"], { message: "Choose activity-based or spend-based" }),
    unit: z.string().trim().min(1, "Enter the unit of the quantity, e.g. tonne-km").max(30),
    value: z.coerce.number({ message: "Enter the factor as a number" }).finite().min(0, "A factor cannot be negative"),
    source: z.string().trim().min(3, "Enter the source (at least 3 characters)").max(200),
    year: z.coerce.number().int().min(2000, "Enter the year of the source").max(thisYear + 1),
  })
  .refine((f) => f.method !== "spend" || f.unit === "INR", {
    message: "Spend-based factors are per INR: set the unit to INR",
    path: ["unit"],
  });

export async function saveScope3Factor(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const f = scope3FactorInput.parse(Object.fromEntries(form));
    await api.saveScope3Factor(f);
    refresh();
    return { ok: true, message: `Saved ${f.label}.` };
  } catch (e) {
    return actionError(e);
  }
}

export async function deleteScope3Factor(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const { key } = z.object({ key: z.string().min(1) }).parse(Object.fromEntries(form));
    await api.deleteScope3Factor(key);
    refresh();
    return { ok: true, message: "Removed." };
  } catch (e) {
    return actionError(e);
  }
}

export async function applyFactorPack(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const pack = z.string().min(1).parse(form.get("pack"));
    const r = await api.applyFactorPack(pack, form.get("overwrite") === "on");
    refresh();
    const kept = r.kept_yours.length ? ` Kept ${r.kept_yours.length} value(s) you had already entered.` : "";
    return { ok: true, message: `Loaded ${r.applied.length} official factor(s) with their sources.${kept}` };
  } catch (e) {
    return actionError(e);
  }
}
