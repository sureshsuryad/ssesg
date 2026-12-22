"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { actionError } from "@/lib/actionError";
import type { ActionState } from "@/lib/actionState";
import { api } from "@/lib/api";
import { SCOPE3_METHODS, fySchema } from "@/lib/schemas";

const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

const entryInput = z
  .object({
    companyId: z.coerce.number().int().positive(),
    fy: fySchema,
    category: z.coerce.number({ message: "Choose a category" }).int().min(1, "Choose a category").max(15),
    method: z.enum(SCOPE3_METHODS, { message: "Choose how this line is measured" }),
    description: z.string().trim().min(3, "Describe the line (at least 3 characters)").max(300),
    quantity: z.preprocess(
      (v) => (typeof v === "string" ? v.replaceAll(",", "").trim() : v),
      z.coerce.number({ message: "Enter the quantity as a number" }).finite().min(0, "The quantity cannot be negative"),
    ),
    factor_key: z.preprocess(blankToUndefined, z.string().max(60).optional()),
    note: z.preprocess(blankToUndefined, z.string().trim().max(2000).optional()),
  })
  .refine((e) => e.method === "supplier" || e.factor_key, {
    message: "Choose the factor from Settings for this line",
    path: ["factor_key"],
  });

export async function addEntry(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const { companyId, ...body } = entryInput.parse(Object.fromEntries(form));
    if (body.method === "supplier") body.factor_key = undefined;
    await api.addScope3Entry(companyId, body);
    refresh();
    return { ok: true, message: `Added "${body.description}" as a draft.` };
  } catch (e) {
    return actionError(e);
  }
}

const decision = z.object({
  companyId: z.coerce.number().int().positive(),
  decision: z.enum(["submit", "approve", "reject", "delete"]),
  comment: z.preprocess(blankToUndefined, z.string().trim().max(1000).optional()),
});

export async function decideEntries(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const d = decision.parse(Object.fromEntries(form));
    const ids = z.array(z.coerce.number().int().positive()).min(1, "Tick at least one line first").parse(form.getAll("id"));
    if (d.decision === "reject" && !d.comment) return { ok: false, message: "Write a comment saying why you reject." };
    if (d.decision === "delete") {
      for (const id of ids) await api.deleteScope3Entry(d.companyId, id);
    } else {
      await api.changeScope3Status(d.companyId, d.decision, ids, d.comment);
    }
    refresh();
    const done = { submit: "Sent for approval", approve: "Approved", reject: "Rejected", delete: "Deleted" }[d.decision];
    return { ok: true, message: `${done}: ${ids.length} line${ids.length === 1 ? "" : "s"}.` };
  } catch (e) {
    return actionError(e);
  }
}
