import "server-only";

import { ApiError, api, errorMessage } from "@/lib/api";

export function downloadProblem(message: string, status: number) {
  return new Response(`${message}\n\nGo back and try again.`, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

/** Streams a file from the API to the browser, signed in as the current visitor. */
export async function proxyDownload(path: string, fallbackName: string): Promise<Response> {
  let res: Response;
  try {
    res = await api.download(path);
  } catch (e) {
    if (e instanceof ApiError) return downloadProblem(e.message, 502);
    throw e;
  }
  if (!res.ok) {
    const body: unknown = await res.json().catch(() => null);
    return downloadProblem(errorMessage(body, res.status), res.status === 404 ? 404 : 502);
  }
  const headers: Record<string, string> = {
    "Content-Type": res.headers.get("Content-Type") ?? "application/octet-stream",
    "Content-Disposition": res.headers.get("Content-Disposition") ?? `attachment; filename="${fallbackName}"`,
    "Cache-Control": "no-store",
  };
  const sha = res.headers.get("X-SHA256");
  if (sha) headers["X-SHA256"] = sha;
  return new Response(res.body, { headers });
}
