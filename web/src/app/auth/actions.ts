"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { actionError } from "@/lib/actionError";
import type { ActionState } from "@/lib/actionState";
import { api } from "@/lib/api";
import { clearToken, setToken } from "@/lib/session";

const loginSchema = z.object({
  email: z.string().trim().min(3, "Enter your email"),
  password: z.string().min(1, "Enter your password"),
  next: z.string().optional(),
});

const registerSchema = z.object({
  name: z.string().trim().min(2, "Enter your name"),
  email: z.email("Enter a valid email"),
  password: z.string().min(8, "Use at least 8 characters for the password"),
});

/** Only allow redirects to pages of this site after sign-in. */
function safeNext(next: string | undefined): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

export async function login(_: ActionState, form: FormData): Promise<ActionState> {
  let next = "/";
  try {
    const input = loginSchema.parse(Object.fromEntries(form));
    const session = await api.login(input.email, input.password);
    await setToken(session.access_token);
    next = safeNext(input.next);
  } catch (e) {
    return actionError(e);
  }
  redirect(next);
}

export async function register(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const input = registerSchema.parse(Object.fromEntries(form));
    const session = await api.register(input.name, input.email, input.password);
    await setToken(session.access_token);
  } catch (e) {
    return actionError(e);
  }
  redirect("/companies/new");
}

export async function logout(): Promise<void> {
  await clearToken();
  redirect("/");
}
