import { Suspense } from "react";

import { ApiProblem } from "@/components/ApiProblem";
import { Card } from "@/components/Card";
import { CompanyHeader } from "@/components/CompanyHeader";
import { YearTabs } from "@/components/YearTabs";
import { api } from "@/lib/api";
import { can, fetchOr, loadCompany } from "@/lib/companyContext";
import { defaultYear, selectableYears } from "@/lib/format";
import { fySchema } from "@/lib/schemas";

import { MaterialityForm } from "./MaterialityForm";

async function Content({ params, searchParams }: Pick<PageProps<"/companies/[id]/materiality">, "params" | "searchParams">) {
  const ctx = await loadCompany(params);
  if ("problem" in ctx) return <ApiProblem message={ctx.problem} />;
  const requested = fySchema.safeParse((await searchParams).fy);
  const loaded = await fetchOr(async () => {
    const years = await api.years(ctx.id);
    const fy = requested.success ? requested.data : defaultYear(years);
    return { years, fy, data: await api.materiality(ctx.id, fy) };
  });
  if ("problem" in loaded) return <ApiProblem message={loaded.problem} />;
  const { years, fy, data } = loaded.data;
  const canEdit = can(ctx.access.role, "admin");
  return (
    <>
      <CompanyHeader ctx={ctx} title="Double materiality" />
      <p className="mt-2 max-w-3xl text-sm text-gray-600">
        Score each topic twice: its impact on people and the planet, and its effect on your finances (1 = very low,
        5 = very high). A topic at or above your threshold on either side is material. Use the result for the BRSR
        question on material issues and to decide what to measure first.
      </p>
      <div className="mt-4">
        <YearTabs companyId={ctx.id} years={selectableYears([...years, fy])} current={fy} path="/materiality" />
      </div>
      {data.message && <p className="mt-4 rounded-md bg-amber-50 p-3 text-sm text-amber-900">{data.message}</p>}
      {data.material.length > 0 && (
        <p className="mt-4 text-sm text-gray-800" data-testid="material-topics">
          <strong>Material in {fy}:</strong> {data.material.join(", ")}
        </p>
      )}
      <div className="mt-4">
        <Card title={`${data.scored} of ${data.total} topics scored`}>
          <MaterialityForm key={data.fy} companyId={ctx.id} data={data} canEdit={canEdit} />
          {!canEdit && <p className="mt-3 text-xs text-gray-500">Company admins fill in the assessment.</p>}
        </Card>
      </div>
    </>
  );
}

export default function MaterialityPage({ params, searchParams }: PageProps<"/companies/[id]/materiality">) {
  return (
    <Suspense fallback={<p className="text-gray-500">Loading…</p>}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}
