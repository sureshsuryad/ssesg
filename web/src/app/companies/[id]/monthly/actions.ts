"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { actionError } from "@/lib/actionError";
import type { ActionState } from "@/lib/actionState";
import { api } from "@/lib/api";
import { fySchema } from "@/lib/schemas";

const entrySchema = z.object({
  metric_code: z.string().min(1),
  month: z.number().int().min(1).max(12),
  value: z.number().min(0, "A month cannot be negative").nullable(),
  unit: z.string().min(1).optional(),
});
const saveSchema = z.object({
  companyId: z.number().int().positive(),
  fy: fySchema,
  siteId: z.number().int().positive().nullable(),
  entries: z.array(entrySchema).max(500),
});

export async function saveMonths(input: z.input<typeof saveSchema>): Promise<ActionState> {
  try {
    const { companyId, fy, siteId, entries } = saveSchema.parse(input);
    if (entries.length === 0) return { ok: false, message: "Nothing changed." };
    await api.saveMonthly(companyId, { fy, site_id: siteId, entries });
    refresh();
    return { ok: true, message: `Saved ${entries.length} month value${entries.length === 1 ? "" : "s"}.` };
  } catch (e) {
    return actionError(e);
  }
}

const rollupSchema = z.object({
  companyId: z.number().int().positive(),
  fy: fySchema,
  siteId: z.number().int().positive().nullable(),
  metricCodes: z.array(z.string().min(1)).min(1),
});

export async function addUpYear(input: z.input<typeof rollupSchema>): Promise<ActionState> {
  try {
    const { companyId, fy, siteId, metricCodes } = rollupSchema.parse(input);
    const res = await api.rollupMonthly(companyId, { fy, site_id: siteId, metric_codes: metricCodes });
    refresh();
    return {
      ok: true,
      message: `Added up 12 months into ${res.saved.length} yearly value${res.saved.length === 1 ? "" : "s"} for ${fy}, saved as draft. Send them for approval on Data entry.`,
    };
  } catch (e) {
    return actionError(e);
  }
}
