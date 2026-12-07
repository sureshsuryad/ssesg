"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { actionError } from "@/lib/actionError";
import type { ActionState } from "@/lib/actionState";
import { api } from "@/lib/api";
import { HAZARDS } from "@/lib/schemas";

const siteInput = z.object({
  companyId: z.coerce.number().int().positive(),
  name: z.string().trim().min(1, "Enter the site name").max(200),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().max(80).optional(),
});

export async function addSite(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const { companyId, name, city, state } = siteInput.parse(Object.fromEntries(form));
    const hazards = z.array(z.enum(HAZARDS)).parse(form.getAll("hazards"));
    await api.addSite(companyId, { name, city: city || undefined, state: state || undefined, hazards });
    refresh();
    return { ok: true, message: `Added ${name}.` };
  } catch (e) {
    return actionError(e);
  }
}
