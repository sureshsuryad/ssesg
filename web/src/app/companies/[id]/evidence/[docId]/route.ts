import { z } from "zod";

import { downloadProblem, proxyDownload } from "@/lib/proxyDownload";

/** The original evidence file exactly as uploaded (its SHA-256 is in the X-SHA256 header). */
export async function GET(_: Request, { params }: RouteContext<"/companies/[id]/evidence/[docId]">) {
  const input = z
    .object({ id: z.coerce.number().int().positive(), docId: z.coerce.number().int().positive() })
    .safeParse(await params);
  if (!input.success) return downloadProblem("This evidence link is not valid.", 400);
  return proxyDownload(`/companies/${input.data.id}/documents/${input.data.docId}/file`, "evidence");
}
