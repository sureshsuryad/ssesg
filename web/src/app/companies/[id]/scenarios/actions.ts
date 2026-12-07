"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { actionError } from "@/lib/actionError";
import type { ActionState } from "@/lib/actionState";
import { api } from "@/lib/api";
import { type ScenarioResult, fySchema } from "@/lib/schemas";

const scenarioInput = z.object({
  companyId: z.number().int().positive(),
  fy: fySchema,
  annualReductionPct: z.number().min(0).max(50),
  renewableSharePct: z.number().min(0).max(100).nullable(),
  efficiencyGainPct: z.number().min(0).max(90),
  fuelToElectricPct: z.number().min(0).max(100),
  kwhPerLitreReplaced: z.number().gt(0).max(100).nullable(),
});
export type ScenarioInput = z.infer<typeof scenarioInput>;

/** Runs the scenario engine in the API. Only calculates; nothing is saved. */
export async function runScenario(
  input: ScenarioInput,
): Promise<{ ok: true; result: ScenarioResult } | { ok: false; message: string }> {
  try {
    const i = scenarioInput.parse(input);
    const result = await api.scenarios(i.companyId, i.fy, i.annualReductionPct, {
      renewable_share_pct: i.renewableSharePct ?? undefined,
      efficiency_gain_pct: i.efficiencyGainPct,
      fuel_to_electric_pct: i.fuelToElectricPct,
      kwh_per_litre_replaced: i.kwhPerLitreReplaced ?? undefined,
    });
    return { ok: true, result };
  } catch (e) {
    const state = actionError(e);
    return { ok: false, message: state?.message ?? "Could not run the scenarios" };
  }
}

const targetInput = z.object({
  companyId: z.coerce.number().int().positive(),
  name: z.string().trim().min(3, "Give the target a name").max(200),
  base_fy: fySchema,
  target_year: z.coerce.number().int().min(2026).max(2070),
  reduction_pct: z.coerce.number().gt(0, "Reduction must be above 0%").max(100),
});

export async function addTarget(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const { companyId, ...body } = targetInput.parse(Object.fromEntries(form));
    await api.addTarget(companyId, body);
    refresh();
    return { ok: true, message: "Target added." };
  } catch (e) {
    return actionError(e);
  }
}

export async function deleteTarget(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const { companyId, targetId } = z
      .object({ companyId: z.coerce.number().int().positive(), targetId: z.coerce.number().int().positive() })
      .parse(Object.fromEntries(form));
    await api.deleteTarget(companyId, targetId);
    refresh();
    return { ok: true, message: "Target removed." };
  } catch (e) {
    return actionError(e);
  }
}
