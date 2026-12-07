import { NextResponse } from "next/server";

import { SESSION_COOKIE } from "@/lib/session";

/** The API refused our sign-in token (expired): forget it and ask the person to sign in again. */
export function GET(request: Request) {
  const res = NextResponse.redirect(new URL("/login?expired=1", request.url));
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
