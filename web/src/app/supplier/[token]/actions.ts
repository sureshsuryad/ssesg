"use server";

import { z } from "zod";

import { actionError } from "@/lib/actionError";
import type { ActionState } from "@/lib/actionState";
import { api } from "@/lib/api";
import { SUPPLIER_QUESTIONS, type SupplierQuestion } from "@/lib/supplierQuestions";

export async function answerPortal(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const token = z.string().min(4).max(100).parse(form.get("token"));
    const body: Record<string, number | boolean> = {};
    for (const [key, q] of Object.entries(SUPPLIER_QUESTIONS) as [SupplierQuestion, (typeof SUPPLIER_QUESTIONS)[SupplierQuestion]][]) {
      const raw = String(form.get(key) ?? "").trim();
      if (raw === "") continue;
      if (q.kind === "bool") {
        body[key] = raw === "yes";
        continue;
      }
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0) return { ok: false, message: `${q.label}: enter a number of 0 or more.` };
      if (q.kind === "percent" && n > 100) return { ok: false, message: `${q.label}: enter 100 or less.` };
      body[key] = n;
    }
    if (Object.keys(body).length === 0) return { ok: false, message: "Answer at least one question." };
    const res = await api.answerPortal(token, body);
    return { ok: true, message: res.message };
  } catch (e) {
    return actionError(e);
  }
}
