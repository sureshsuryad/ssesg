"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { actionError } from "@/lib/actionError";
import type { ActionState } from "@/lib/actionState";
import { api } from "@/lib/api";
import { fySchema, type ImportResult } from "@/lib/schemas";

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

export async function copyPreviousYear(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const { companyId, fy } = ids.parse({ companyId: form.get("companyId"), fy: form.get("fy") });
    const r = await api.copyPreviousYear(companyId, fy);
    refresh();
    if (r.copied === 0) {
      return { ok: true, message: `Nothing copied: every approved ${r.from_fy} value already has a ${fy} value.` };
    }
    return {
      ok: true,
      message: `Copied ${r.copied} approved value${r.copied === 1 ? "" : "s"} from ${r.from_fy} as drafts. Check each one, change what is different this year, then send for approval.`,
    };
  } catch (e) {
    return actionError(e);
  }
}

const MAX_FILE = 4_000_000;
const fileSchema = z
  .instanceof(File, { message: "Choose a file first" })
  .refine((f) => f.size > 0, "Choose a file first")
  .refine((f) => f.size <= MAX_FILE, "File too large (max 4 MB)");

type ImportOutcome = { ok: true; data: ImportResult } | { ok: false; message: string };

/** Checks (dryRun) or saves an Excel / CSV import. Saving only happens when the check found no errors. */
export async function runImport(form: FormData): Promise<ImportOutcome> {
  try {
    const { companyId, fy } = ids.parse({ companyId: form.get("companyId"), fy: form.get("fy") });
    const file = fileSchema.parse(form.get("file"));
    const dryRun = form.get("save") !== "1";
    const data = await api.importValues(companyId, fy, file, dryRun);
    if (!dryRun) refresh();
    return { ok: true, data };
  } catch (e) {
    return { ok: false, message: actionError(e)?.message ?? "Something went wrong" };
  }
}
