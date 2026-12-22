"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { actionError } from "@/lib/actionError";
import type { ActionState } from "@/lib/actionState";
import { api } from "@/lib/api";
import { creditInputSchema, projectInputSchema } from "@/lib/schemas";

const companyId = z.coerce.number().int().positive();
const optNum = (v: FormDataEntryValue | null) => (v === null || String(v).trim() === "" ? null : Number(v));
const optText = (v: FormDataEntryValue | null) => (v === null || String(v).trim() === "" ? null : String(v).trim());

export async function addProject(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const id = companyId.parse(form.get("companyId"));
    const body = projectInputSchema.parse({
      name: form.get("name"),
      lever: form.get("lever"),
      scope: form.get("scope"),
      status: form.get("status"),
      start_fy: optText(form.get("start_fy")),
      expected_tco2e_per_year: form.get("expected"),
      capex_inr: optNum(form.get("capex")),
      annual_saving_inr: optNum(form.get("saving")),
      life_years: optNum(form.get("life")),
      owner: optText(form.get("owner")),
      note: null,
    });
    await api.addProject(id, body);
    refresh();
    return { ok: true, message: `Added ${body.name}.` };
  } catch (e) {
    return actionError(e);
  }
}

export async function addCredit(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const id = companyId.parse(form.get("companyId"));
    const status = form.get("status");
    const body = creditInputSchema.parse({
      registry: form.get("registry"),
      project_name: form.get("project_name"),
      serial: optText(form.get("serial")),
      credit_type: form.get("credit_type"),
      vintage: form.get("vintage"),
      quantity_tco2e: form.get("quantity"),
      status,
      retired_fy: status === "retired" ? optText(form.get("retired_fy")) : null,
      source_document_id: null,
    });
    await api.addCredit(id, body);
    refresh();
    return { ok: true, message: `Recorded ${body.quantity_tco2e} tCO2e of credits from ${body.project_name}.` };
  } catch (e) {
    return actionError(e);
  }
}

export async function saveTargetDetail(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const id = companyId.parse(form.get("companyId"));
    const targetId = z.coerce.number().int().positive().parse(form.get("targetId"));
    const body = z
      .object({
        scope: z.enum(["s12", "s3"]),
        kind: z.enum(["near_term", "long_term", "net_zero"]),
        sbti_status: z.enum(["none", "committed", "validated"]),
      })
      .parse(Object.fromEntries(form));
    await api.setTargetDetail(id, targetId, body);
    refresh();
    return { ok: true, message: "Saved." };
  } catch (e) {
    return actionError(e);
  }
}
