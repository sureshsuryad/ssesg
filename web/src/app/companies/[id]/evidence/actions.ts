"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { actionError } from "@/lib/actionError";
import type { ActionState } from "@/lib/actionState";
import { api } from "@/lib/api";

export async function attachEvidence(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const i = z
      .object({
        companyId: z.coerce.number().int().positive(),
        valueId: z.coerce.number().int().positive(),
        documentId: z.coerce.number({ message: "Choose a document" }).int().positive("Choose a document"),
      })
      .parse({ companyId: form.get("companyId"), valueId: form.get("valueId"), documentId: form.get("documentId") });
    await api.linkEvidence(i.companyId, i.valueId, i.documentId);
    refresh();
    return { ok: true, message: "Document attached." };
  } catch (e) {
    return actionError(e);
  }
}
