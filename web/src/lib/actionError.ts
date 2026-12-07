import "server-only";

import { unstable_rethrow } from "next/navigation";
import { z } from "zod";

import type { ActionState } from "./actionState";
import { ApiError } from "./api";

/** Turns an error from a form action into a message for the form; lets redirects through. */
export function actionError(e: unknown): ActionState {
  unstable_rethrow(e);
  if (e instanceof z.ZodError) {
    return { ok: false, message: e.issues.map((i) => i.message).join("; ") };
  }
  if (e instanceof ApiError) return { ok: false, message: e.message };
  console.error(e);
  return { ok: false, message: "Something went wrong. Please try again." };
}
