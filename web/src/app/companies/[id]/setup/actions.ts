"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { actionError } from "@/lib/actionError";
import type { ActionState } from "@/lib/actionState";
import { api } from "@/lib/api";
import { profileInputSchema } from "@/lib/schemas";

export async function saveProfile(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const companyId = z.coerce.number().int().positive().parse(form.get("companyId"));
    const raw = Object.fromEntries(form);
    const body = profileInputSchema.parse({
      country: String(raw.country ?? "").trim().toUpperCase(),
      currency: String(raw.currency ?? "").trim().toUpperCase(),
      reporting_period: raw.reporting_period,
      base_year: raw.base_year ? raw.base_year : null,
      boundary: raw.boundary,
      modules: form.getAll("modules"),
      simple: form.get("simple") === "on",
    });
    await api.saveProfile(companyId, body);
    refresh();
    return { ok: true, message: "Saved. Your menu and Home now follow these settings." };
  } catch (e) {
    return actionError(e);
  }
}
