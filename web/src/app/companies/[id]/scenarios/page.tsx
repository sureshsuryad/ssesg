import { Suspense } from "react";

import { ApiProblem } from "@/components/ApiProblem";
import { CompanyHeader } from "@/components/CompanyHeader";
import { YearTabs } from "@/components/YearTabs";
import { api } from "@/lib/api";
import { can, fetchOr, loadCompany } from "@/lib/companyContext";
import { fySchema } from "@/lib/schemas";

import { ScenarioExplorer } from "./ScenarioExplorer";
import { Targets } from "./Targets";

async function Content({
  params,
  searchParams,
}: Pick<PageProps<"/companies/[id]/scenarios">, "params" | "searchParams">) {
  const ctx = await loadCompany(params);
  if ("problem" in ctx) return <ApiProblem message={ctx.problem} />;
  const yearsRes = await fetchOr(() => api.years(ctx.id));
  if ("problem" in yearsRes) return <ApiProblem message={yearsRes.problem} />;
  const years = yearsRes.data;
  {
    if (years.length === 0) {
      return (
        <>
          <CompanyHeader ctx={ctx} title="Scenarios & targets" />
          <p className="mt-6 rounded-lg border border-dashed border-gray-300 bg-white p-6 text-gray-600">
            Enter energy and financial data first. Scenarios project your emissions and climate costs from it.
          </p>
        </>
      );
    }
    const requested = fySchema.safeParse((await searchParams).fy);
    const fy = requested.success && years.includes(requested.data) ? requested.data : years[years.length - 1];
    const loaded = await fetchOr(() =>
      Promise.all([
        api.scenarios(ctx.id, fy, 0, { efficiency_gain_pct: 0, fuel_to_electric_pct: 0 }),
        api.emissions(ctx.id, fy),
        api.targets(ctx.id),
      ]),
    );
    if ("problem" in loaded) return <ApiProblem message={loaded.problem} />;
    const [initial, emissions, targets] = loaded.data;

    return (
      <>
        <CompanyHeader ctx={ctx} title="Scenarios & targets">
          <YearTabs companyId={ctx.id} years={years} current={fy} path="/scenarios" />
        </CompanyHeader>
        <p className="mt-2 max-w-3xl text-sm text-gray-600">
          Three NGFS-style climate scenarios: carbon cost (emissions × carbon price) plus physical-risk cost, for 2030,
          2040 and 2050. Move the sliders to see what reduction actions would save. Nothing here is saved.
        </p>
        <div className="mt-6">
          <ScenarioExplorer
            key={fy}
            companyId={ctx.id}
            fy={fy}
            initial={initial}
            currentRenewablePct={emissions.renewable_share_pct}
          />
        </div>
        <section className="mt-10" aria-label="Reduction targets">
          <h2 className="mb-3 text-lg font-semibold text-gray-900">Reduction targets</h2>
          <Targets companyId={ctx.id} targets={targets} years={years} canManage={can(ctx.access.role, "admin")} />
        </section>
      </>
    );
  }
}

export default function ScenariosPage({ params, searchParams }: PageProps<"/companies/[id]/scenarios">) {
  return (
    <Suspense fallback={<p className="text-gray-500">Running scenarios…</p>}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}
