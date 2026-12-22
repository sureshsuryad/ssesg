import { z } from "zod";

import { downloadProblem, proxyDownload } from "@/lib/proxyDownload";
import { fySchema } from "@/lib/schemas";

/** The ZIP for an assurance provider or BRSR Core assessor (values, workbook, audit trail, evidence files). */
export async function GET(request: Request, { params }: RouteContext<"/companies/[id]/assurance-pack">) {
  const input = z
    .object({ id: z.coerce.number().int().positive(), fy: fySchema })
    .safeParse({ id: (await params).id, fy: new URL(request.url).searchParams.get("fy") });
  if (!input.success) return downloadProblem("This download link is not valid.", 400);
  const { id, fy } = input.data;
  return proxyDownload(`/companies/${id}/assurance-pack?fy=${encodeURIComponent(fy)}`, `assurance-pack-${fy}.zip`);
}
