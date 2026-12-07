"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { actionError } from "@/lib/actionError";
import type { ActionState } from "@/lib/actionState";
import { api } from "@/lib/api";
import { fySchema } from "@/lib/schemas";

const ids = z.object({ companyId: z.coerce.number().int().positive(), fy: fySchema });

/**
 * Form fields: value:<CODE> holds what the person typed and original:<CODE> what was loaded.
 * Only changed, non-empty values are sent, so untouched values keep their approval status.
 */
export async function saveData(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const { companyId, fy } = ids.parse({ companyId: form.get("companyId"), fy: form.get("fy") });
    const changed: { metric_code: string; value: number }[] = [];
    const problems: string[] = [];
    for (const [key, raw] of form.entries()) {
      if (!key.startsWith("value:") || typeof raw !== "string") continue;
      const code = key.slice("value:".length);
      const typed = raw.trim().replaceAll(",", "");
      const original = String(form.get(`original:${code}`) ?? "");
      if (typed === "" || typed === original) continue;
      const value = Number(typed);
      if (!Number.isFinite(value)) problems.push(`${code}: "${raw}" is not a number`);
      else if (value < 0) problems.push(`${code}: cannot be negative`);
      else changed.push({ metric_code: code, value });
    }
    if (problems.length) return { ok: false, message: problems.join("; ") };
    if (changed.length === 0) return { ok: false, message: "Nothing changed. Type a new value first." };
    await api.saveValues(companyId, fy, changed);
    refresh();
    return { ok: true, message: `Saved ${changed.length} value${changed.length === 1 ? "" : "s"} as draft.` };
  } catch (e) {
    return actionError(e);
  }
}

export async function submitForApproval(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const { companyId } = ids.parse({ companyId: form.get("companyId"), fy: form.get("fy") });
    const valueIds = z.array(z.coerce.number().int().positive()).min(1, "Nothing to submit").parse(form.getAll("id"));
    await api.changeStatus(companyId, "submit", valueIds);
    refresh();
    return { ok: true, message: `Sent ${valueIds.length} value${valueIds.length === 1 ? "" : "s"} for approval.` };
  } catch (e) {
    return actionError(e);
  }
}
