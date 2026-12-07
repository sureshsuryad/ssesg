import { Suspense } from "react";

import { ApiProblem } from "@/components/ApiProblem";
import { CompanyHeader } from "@/components/CompanyHeader";
import { YearTabs } from "@/components/YearTabs";
import Link from "next/link";

import { ApiRequestError, api } from "@/lib/api";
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
        // A 409 means Settings are not complete yet: show what is missing, not an error page.
        api
          .scenarios(ctx.id, fy, 0, { efficiency_gain_pct: 0, fuel_to_electric_pct: 0 })
          .catch((e: unknown) => {
            if (e instanceof ApiRequestError && e.status === 409) return { setupNeeded: e.message };
            throw e;
          }),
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
          The climate scenarios entered in Settings: carbon cost (emissions × carbon price) plus physical-risk cost,
          for each year they cover. Move the sliders to see what reduction actions would save. Nothing here is saved.
        </p>
        <div className="mt-6">
          {"setupNeeded" in initial ? (
            <div
              className="rounded-lg border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950"
              data-testid="scenario-setup"
            >
              <p className="font-semibold">Scenarios cannot run yet</p>
              <p className="mt-1">{initial.setupNeeded}</p>
              <Link href="/settings" className="mt-2 inline-block font-medium underline">
                Go to Settings
              </Link>
            </div>
          ) : (
            <ScenarioExplorer
              key={fy}
              companyId={ctx.id}
              fy={fy}
              initial={initial}
              currentRenewablePct={emissions.renewable_share_pct}
            />
          )}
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
