"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { actionError } from "@/lib/actionError";
import type { ActionState } from "@/lib/actionState";
import { api } from "@/lib/api";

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
    const token = res.portal_path.split("/").pop() ?? "";
    return { ok: true, message: `Invited ${res.name}.`, portalPath: `/supplier/${token}` };
  } catch (e) {
    return actionError(e);
  }
}
