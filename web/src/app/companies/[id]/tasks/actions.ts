"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { actionError } from "@/lib/actionError";
import type { ActionState } from "@/lib/actionState";
import { api } from "@/lib/api";
import { ownerInputSchema } from "@/lib/schemas";

const companyId = z.coerce.number().int().positive();

export async function assignOwner(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const id = companyId.parse(form.get("companyId"));
    const site = String(form.get("site_id") ?? "");
    const body = ownerInputSchema.parse({
      metric_code: form.get("metric_code"),
      site_id: site ? Number(site) : null,
      email: form.get("email"),
      frequency: form.get("frequency"),
      due_days: Number(form.get("due_days")),
    });
    const saved = await api.setOwner(id, body);
    refresh();
    return { ok: true, message: `${saved.name || saved.email} now provides ${saved.label}${saved.site ? ` at ${saved.site}` : ""}.` };
  } catch (e) {
    return actionError(e);
  }
}

export async function removeOwner(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const id = companyId.parse(form.get("companyId"));
    await api.removeOwner(id, z.coerce.number().int().positive().parse(form.get("ownerId")));
    refresh();
    return { ok: true, message: "Removed." };
  } catch (e) {
    return actionError(e);
  }
}
