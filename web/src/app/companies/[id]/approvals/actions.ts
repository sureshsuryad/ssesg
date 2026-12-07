"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { actionError } from "@/lib/actionError";
import type { ActionState } from "@/lib/actionState";
import { api } from "@/lib/api";

const decisionSchema = z.object({
  companyId: z.coerce.number().int().positive(),
  decision: z.enum(["approve", "reject"], "Choose approve or reject"),
  comment: z.string().trim().max(500).optional(),
  ids: z.array(z.coerce.number().int().positive()).min(1, "Tick at least one value first"),
});

export async function decide(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const input = decisionSchema.parse({
      companyId: form.get("companyId"),
      decision: form.get("decision"),
      comment: form.get("comment") ?? undefined,
      ids: form.getAll("id"),
    });
    if (input.decision === "reject" && !input.comment) {
      return { ok: false, message: "Add a comment saying why, so the person entering data knows what to fix." };
    }
    await api.changeStatus(input.companyId, input.decision, input.ids, input.comment || undefined);
    refresh();
    const n = input.ids.length;
    return {
      ok: true,
      message: `${input.decision === "approve" ? "Approved" : "Rejected"} ${n} value${n === 1 ? "" : "s"}.`,
    };
  } catch (e) {
    return actionError(e);
  }
}
