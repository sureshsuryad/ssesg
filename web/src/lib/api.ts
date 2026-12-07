import "server-only";

import { z } from "zod";

import {
  companiesSchema,
  companySchema,
  dashboardSchema,
  emissionsSchema,
  yearsSchema,
} from "./schemas";

/** Thrown when the API answers 404, so pages can show "not found". */
export class NotFoundError extends Error {}

/** Thrown when the API cannot be reached or returns something unexpected. */
export class ApiError extends Error {}

function baseUrl(): string {
  return (process.env.API_URL ?? "http://localhost:8000").replace(/\/$/, "");
}

async function get<T>(path: string, schema: z.ZodType<T>): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (process.env.API_KEY) headers["X-API-Key"] = process.env.API_KEY;

  let res: Response;
  try {
    res = await fetch(`${baseUrl()}${path}`, { headers, cache: "no-store" });
  } catch {
    throw new ApiError(
      "Cannot reach the ESG Compass API. Check that the backend is running.",
    );
  }
  if (res.status === 404) throw new NotFoundError(path);
  if (!res.ok) throw new ApiError(`The API returned an error (${res.status}).`);

  const parsed = schema.safeParse(await res.json());
  if (!parsed.success) {
    throw new ApiError(
      `Unexpected response from ${path}: ${z.prettifyError(parsed.error)}`,
    );
  }
  return parsed.data;
}

const q = (fy: string) => `?fy=${encodeURIComponent(fy)}`;

export const api = {
  companies: () => get("/companies", companiesSchema),
  company: (id: number) => get(`/companies/${id}`, companySchema),
  years: (id: number) => get(`/companies/${id}/years`, yearsSchema),
  dashboard: (id: number, fy: string) =>
    get(`/companies/${id}/dashboard${q(fy)}`, dashboardSchema),
  emissions: (id: number, fy: string) =>
    get(`/companies/${id}/emissions${q(fy)}`, emissionsSchema),
};
