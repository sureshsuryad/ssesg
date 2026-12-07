/** What every form action returns, so forms can show a success or error message. */
export type ActionState = { ok: boolean; message: string } | null;
