import { Suspense } from "react";

import { ApiProblem } from "@/components/ApiProblem";
import { CompanyHeader, RoleHint } from "@/components/CompanyHeader";
import { YearTabs } from "@/components/YearTabs";
import { api } from "@/lib/api";
import { can, fetchOr, loadCompany } from "@/lib/companyContext";
import { defaultYear, previousFy, selectableYears } from "@/lib/format";
import { fySchema } from "@/lib/schemas";

import { DataEntryForm } from "./DataEntryForm";
import { FasterInput } from "./FasterInput";

async function Content({ params, searchParams }: Pick<PageProps<"/companies/[id]/data">, "params" | "searchParams">) {
  const ctx = await loadCompany(params);
  if ("problem" in ctx) return <ApiProblem message={ctx.problem} />;

  const query = await searchParams;
  const requested = fySchema.safeParse(query.fy);
  const loaded_ = typeof query.loaded === "string" ? query.loaded.slice(0, 20) : "";
  const loaded = await fetchOr(async () => {
    const [years, metrics] = await Promise.all([api.years(ctx.id), api.metrics()]);
    const fy = requested.success ? requested.data : defaultYear(years);
    const [values, quality] = await Promise.all([api.values(ctx.id, fy), api.evidenceQuality(ctx.id, fy)]);
    return { years, metrics, fy, values, levels: Object.fromEntries(quality.values.map((v) => [v.id, v.level])) };
  });
  if ("problem" in loaded) return <ApiProblem message={loaded.problem} />;
  const { years, metrics, fy, values, levels } = loaded.data;
  {
    const canEdit = can(ctx.access.role, "data_entry");

    return (
      <>
        <CompanyHeader ctx={ctx} title="Data entry" />
        <div className="mt-4">
          <YearTabs
            companyId={ctx.id}
            years={selectableYears([...years, fy])}
            current={fy}
            path="/data"
          />
        </div>
        {!canEdit && (
          <div className="mt-4">
            <RoleHint ctx={ctx} need="Entering data needs the data entry role or higher." />
          </div>
        )}
        {canEdit && (
          <div className="mt-6">
            <FasterInput key={fy} companyId={ctx.id} fy={fy} previousFy={previousFy(fy)} />
          </div>
        )}
        <div className="mt-6">
          <DataEntryForm
            key={`${fy}:${loaded_}`}
            companyId={ctx.id}
            fy={fy}
            metrics={metrics}
            values={values}
            levels={levels}
            canEdit={canEdit}
          />
        </div>
      </>
    );
  }
}

export default function DataPage({ params, searchParams }: PageProps<"/companies/[id]/data">) {
  return (
    <Suspense fallback={<p className="text-gray-500">Loading data…</p>}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}
