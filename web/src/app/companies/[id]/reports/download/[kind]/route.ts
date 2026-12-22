import { z } from "zod";

import { downloadProblem as problem, proxyDownload } from "@/lib/proxyDownload";
import { fySchema } from "@/lib/schemas";

const KINDS = ["brsr", "gri", "tcfd"] as const;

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
  return proxyDownload(`/companies/${input.data.id}/reports/${input.data.kind}?${query}`, `${kind}-${fy}.docx`);
}
