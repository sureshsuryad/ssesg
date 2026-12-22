"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { actionError } from "@/lib/actionError";
import type { ActionState } from "@/lib/actionState";
import { api } from "@/lib/api";
import { fySchema } from "@/lib/schemas";

const inviteInput = z.object({
  companyId: z.coerce.number().int().positive(),
  name: z.string().trim().min(2, "Enter the supplier's name").max(200),
  category: z.string().trim().min(1).max(100),
  spend_crore: z.coerce.number().min(0, "Spend cannot be negative"),
  is_msme: z.literal("on").optional(),
});

export type InviteState = (ActionState & { portalPath?: string }) | null;

export async function inviteSupplier(_: InviteState, form: FormData): Promise<InviteState> {
  try {
    const i = inviteInput.parse(Object.fromEntries(form));
    const res = await api.inviteSupplier(i.companyId, {
      name: i.name,
      category: i.category,
      annual_spend_inr: i.spend_crore * 1e7,
      is_msme: i.is_msme === "on",
    });
    refresh();
    return {
      ok: true,
      message: `Invited ${res.name}.`,
      portalPath: `/supplier/${encodeURIComponent(res.portal_token)}`,
    };
  } catch (e) {
    return actionError(e);
  }
}

const toScope3Input = z.object({
  companyId: z.coerce.number().int().positive(),
  supplierId: z.coerce.number().int().positive(),
  fy: fySchema,
  category: z.coerce.number({ message: "Choose a category" }).int().min(1, "Choose a category").max(15),
});

/** Turns a supplier's answer (tCO2e of what it supplied) into a draft Scope 3 line. */
export async function addSupplierToScope3(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const { companyId, supplierId, fy, category } = toScope3Input.parse(Object.fromEntries(form));
    await api.supplierToScope3(companyId, supplierId, fy, category);
    refresh();
    return { ok: true, message: `Added to Scope 3 for ${fy} as a draft.` };
  } catch (e) {
    return actionError(e);
  }
}
