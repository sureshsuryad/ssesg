"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { actionError } from "@/lib/actionError";
import type { ActionState } from "@/lib/actionState";
import { api } from "@/lib/api";
import { fySchema } from "@/lib/schemas";

const base = z.object({ companyId: z.coerce.number().int().positive(), fy: fySchema, qid: z.string().min(1).max(40) });

export async function saveAnswer(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const { companyId, fy, qid } = base.parse(Object.fromEntries(form));
    const text = z.string().trim().min(1, "Write an answer first").max(20000).parse(form.get("text"));
    const owner = String(form.get("owner") ?? "");
    await api.saveBrsrAnswer(companyId, qid, { fy, text, owner_email: owner || null });
    refresh();
    return { ok: true, message: "Saved as draft." };
  } catch (e) {
    return actionError(e);
  }
}

const ACTIONS = { submit: "Sent for approval.", approve: "Approved.", reject: "Sent back." } as const;

export async function answerAction(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const { companyId, fy, qid } = base.parse(Object.fromEntries(form));
    const action = z.enum(["submit", "approve", "reject"]).parse(form.get("action"));
    await api.brsrAction(companyId, action, { fy, question_ids: [qid] });
    refresh();
    return { ok: true, message: ACTIONS[action] };
  } catch (e) {
    return actionError(e);
  }
}

export async function copyLastYear(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const companyId = z.coerce.number().int().positive().parse(form.get("companyId"));
    const fy = fySchema.parse(form.get("fy"));
    const res = await api.copyBrsr(companyId, fy);
    refresh();
    return { ok: res.copied.length > 0, message: res.message };
  } catch (e) {
    return actionError(e);
  }
}
