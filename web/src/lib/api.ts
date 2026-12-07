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

/** The API address from API_URL, checked so a typo gives a clear error. */
export function baseUrl(raw: string | undefined = process.env.API_URL): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed && process.env.VERCEL) {
    throw new ApiError(
      "API_URL is not set for this deployment. Add it in Vercel (Settings > Environment Variables), then redeploy.",
    );
  }
  const value = trimmed || "http://localhost:8000";
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ApiError(
      "API_URL is not a valid web address. It should look like https://esg-compass-api.onrender.com",
    );
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ApiError("API_URL must start with http:// or https://");
  }
  return url.origin + url.pathname.replace(/\/+$/, "");
}

async function get<T>(path: string, schema: z.ZodType<T>): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (process.env.API_KEY) headers["X-API-Key"] = process.env.API_KEY;

  const base = baseUrl();
  let res: Response;
  try {
    res = await fetch(`${base}${path}`, { headers, cache: "no-store" });
  } catch (e) {
    const reason = e instanceof Error ? (e.cause ?? e.message) : e;
    throw new ApiError(
      `Cannot reach the ESG Compass API at ${base} (${String(reason)}). Check API_URL and that the backend is running.`,
    );
  }
  if (res.status === 401) {
    throw new ApiError("The API refused the key (401). Check that API_KEY matches the backend.");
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
