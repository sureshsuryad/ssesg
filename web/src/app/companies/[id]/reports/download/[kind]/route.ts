import { z } from "zod";

import { ApiError, api, errorMessage } from "@/lib/api";
import { fySchema } from "@/lib/schemas";

const KINDS = ["brsr", "gri", "tcfd"] as const;

function problem(message: string, status: number) {
  return new Response(`${message}\n\nGo back and try again.`, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

/** Streams a Word report from the API to the browser, signed in as the current visitor. */
export async function GET(request: Request, { params }: RouteContext<"/companies/[id]/reports/download/[kind]">) {
  const { id, kind } = await params;
  const url = new URL(request.url);
  const input = z
    .object({
      id: z.coerce.number().int().positive(),
      kind: z.enum(KINDS),
      fy: fySchema,
      approved: z.enum(["0", "1"]).default("0"),
    })
    .safeParse({ id, kind, fy: url.searchParams.get("fy"), approved: url.searchParams.get("approved") ?? undefined });
  if (!input.success) return problem("This report link is not valid.", 400);

  const { fy, approved } = input.data;
  const query = new URLSearchParams({ fy, approved_only: approved === "1" ? "true" : "false" });
  let res: Response;
  try {
    res = await api.download(`/companies/${input.data.id}/reports/${input.data.kind}?${query}`);
  } catch (e) {
    if (e instanceof ApiError) return problem(e.message, 502);
    throw e;
  }
  if (!res.ok) {
    const body: unknown = await res.json().catch(() => null);
    return problem(errorMessage(body, res.status), res.status === 404 ? 404 : 502);
  }
  return new Response(res.body, {
    headers: {
      "Content-Type":
        res.headers.get("Content-Type") ??
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": res.headers.get("Content-Disposition") ?? `attachment; filename="${kind}-${fy}.docx"`,
      "Cache-Control": "no-store",
    },
  });
}
