"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { actionError } from "@/lib/actionError";
import type { ActionState } from "@/lib/actionState";
import { api } from "@/lib/api";
import { roleSchema } from "@/lib/schemas";

const companyId = z.coerce.number().int().positive();

const addInput = z.object({
  companyId,
  email: z.email("Enter a valid email"),
  role: roleSchema,
  name: z.string().trim().max(200).optional(),
  password: z.string().max(200).optional(),
});

export async function addMember(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const i = addInput.parse(Object.fromEntries(form));
    if (i.password && i.password.length < 8) return { ok: false, message: "The first password needs at least 8 characters." };
    const res = await api.addMember(i.companyId, {
      email: i.email,
      role: i.role,
      name: i.name || undefined,
      password: i.password || undefined,
    });
    refresh();
    return {
      ok: true,
      message: res.new_account
        ? `Added ${res.email}. Share the first password with them privately; they can sign in now.`
        : `Added ${res.email}. They will see this company after signing in.`,
    };
  } catch (e) {
    return actionError(e);
  }
}

export async function changeRole(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const i = z
      .object({ companyId, userId: z.coerce.number().int().positive(), role: roleSchema })
      .parse(Object.fromEntries(form));
    await api.changeRole(i.companyId, i.userId, i.role);
    refresh();
    return { ok: true, message: "Role updated." };
  } catch (e) {
    return actionError(e);
  }
}

export async function removeMember(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const i = z.object({ companyId, userId: z.coerce.number().int().positive() }).parse(Object.fromEntries(form));
    await api.removeMember(i.companyId, i.userId);
    refresh();
    return { ok: true, message: "Removed from the company." };
  } catch (e) {
    return actionError(e);
  }
}
