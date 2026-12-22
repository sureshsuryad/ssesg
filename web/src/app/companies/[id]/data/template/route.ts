import { z } from "zod";

import { downloadProblem, proxyDownload } from "@/lib/proxyDownload";
import { fySchema } from "@/lib/schemas";

/** The Excel import template for one year, pre-filled with values already entered. */
export async function GET(request: Request, { params }: RouteContext<"/companies/[id]/data/template">) {
  const input = z
    .object({ id: z.coerce.number().int().positive(), fy: fySchema })
    .safeParse({ id: (await params).id, fy: new URL(request.url).searchParams.get("fy") });
  if (!input.success) return downloadProblem("This template link is not valid.", 400);
  const { id, fy } = input.data;
  return proxyDownload(`/companies/${id}/import/template?fy=${encodeURIComponent(fy)}`, `esg-import-${fy}.xlsx`);
}
