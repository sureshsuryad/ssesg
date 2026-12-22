import "server-only";

import { notFound } from "next/navigation";

import { ApiError, NotFoundError, api } from "./api";
import type { Company, MyRole } from "./schemas";

export type CompanyContext = { id: number; company: Company; access: MyRole };

/**
 * Loads the company a page is about plus the visitor's role there. Unknown or private
 * companies show the 404 page. Returns { problem } when the API cannot be used.
 */
export async function loadCompany(
  params: Promise<{ id: string }>,
): Promise<CompanyContext | { problem: string }> {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  try {
    const [company, access] = await Promise.all([api.company(id), api.myRole(id)]);
    return { id, company, access };
  } catch (e) {
    if (e instanceof NotFoundError) notFound();
    if (e instanceof ApiError) return { problem: e.message };
    throw e;
  }
}

/** True when the role is at least `minimum` (viewer < data_entry < approver < admin). */
export { can } from "./roles";

/** Runs API calls; returns { data } or, when the API cannot be used, { problem } for <ApiProblem>. */
export async function fetchOr<T>(fn: () => Promise<T>): Promise<{ data: T } | { problem: string }> {
  try {
    return { data: await fn() };
  } catch (e) {
    if (e instanceof ApiError) return { problem: e.message };
    throw e;
  }
}
