import "server-only";

import { cookies } from "next/headers";

/**
 * The sign-in token issued by the API, kept in an httpOnly cookie so page scripts
 * can never read it. The API checks the token on every request; this app only carries it.
 */
export const SESSION_COOKIE = "esg_session";
const TWELVE_HOURS = 12 * 60 * 60;

export async function getToken(): Promise<string | undefined> {
  return (await cookies()).get(SESSION_COOKIE)?.value || undefined;
}

export async function setToken(token: string): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: TWELVE_HOURS,
  });
}

export async function clearToken(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}
