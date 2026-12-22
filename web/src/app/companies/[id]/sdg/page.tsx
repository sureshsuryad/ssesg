import { Suspense } from "react";

import { ApiProblem } from "@/components/ApiProblem";
import { CompanyHeader } from "@/components/CompanyHeader";
import { YearTabs } from "@/components/YearTabs";
import { api } from "@/lib/api";
import { fetchOr, loadCompany } from "@/lib/companyContext";
import { defaultYear, formatNumber, selectableYears } from "@/lib/format";
import { fySchema } from "@/lib/schemas";

async function Content({ params, searchParams }: Pick<PageProps<"/companies/[id]/sdg">, "params" | "searchParams">) {
  const ctx = await loadCompany(params);
  if ("problem" in ctx) return <ApiProblem message={ctx.problem} />;
  const requested = fySchema.safeParse((await searchParams).fy);
  const loaded = await fetchOr(async () => {
    const years = await api.years(ctx.id);
    const fy = requested.success ? requested.data : defaultYear(years);
    return { years, fy, sdg: await api.sdg(ctx.id, fy) };
  });
  if ("problem" in loaded) return <ApiProblem message={loaded.problem} />;
  const { years, fy, sdg } = loaded.data;
  return (
    <>
      <CompanyHeader ctx={ctx} title="UN Sustainable Development Goals" />
      <p className="mt-2 max-w-3xl text-sm text-gray-600">{sdg.note}</p>
      <div className="mt-4">
        <YearTabs companyId={ctx.id} years={selectableYears([...years, fy])} current={fy} path="/sdg" />
      </div>
      <ul className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3" data-testid="sdg-goals">
        {sdg.goals.map((g) => (
          <li key={g.goal} className="rounded-lg border border-gray-200 bg-white p-4">
            <p className="font-semibold text-gray-900">
              SDG {g.goal} · {g.title}
            </p>
            <p className="text-xs text-gray-600">
              {g.reported} of {g.linked} linked metrics reported in {fy}
            </p>
            <ul className="mt-2 space-y-1 text-sm">
              {g.metrics.map((m) => (
                <li key={m.metric_code} className="flex justify-between gap-2">
                  <span className="text-gray-700">{m.label}</span>
                  <span className="tabular-nums text-gray-900">
                    {m.value == null ? "Not reported" : `${formatNumber(m.value, 2)} ${m.unit}`}
                  </span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </>
  );
}

export default function SdgPage({ params, searchParams }: PageProps<"/companies/[id]/sdg">) {
  return (
    <Suspense fallback={<p className="text-gray-500">Loading…</p>}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}
