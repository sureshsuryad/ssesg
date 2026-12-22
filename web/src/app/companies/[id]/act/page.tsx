import Link from "next/link";
import { Suspense } from "react";

import { ApiProblem } from "@/components/ApiProblem";
import { Card } from "@/components/Card";
import { CompanyHeader } from "@/components/CompanyHeader";
import { YearTabs } from "@/components/YearTabs";
import { api } from "@/lib/api";
import { can, fetchOr, loadCompany } from "@/lib/companyContext";
import { defaultYear, formatNumber, formatPct, selectableYears } from "@/lib/format";
import { fySchema } from "@/lib/schemas";

import { CreditForm, PROJECT_STATUS_LABELS, ProjectForm, TargetDetailForm } from "./ActForms";

const PROGRESS = {
  on_track: { label: "On track", style: "bg-emerald-50 text-emerald-800" },
  off_track: { label: "Off track", style: "bg-red-50 text-red-800" },
  no_data: { label: "Not enough data", style: "bg-gray-100 text-gray-700" },
} as const;

async function Content({ params, searchParams }: Pick<PageProps<"/companies/[id]/act">, "params" | "searchParams">) {
  const ctx = await loadCompany(params);
  if ("problem" in ctx) return <ApiProblem message={ctx.problem} />;
  const requested = fySchema.safeParse((await searchParams).fy);
  const loaded = await fetchOr(async () => {
    const years = await api.years(ctx.id);
    const fy = requested.success ? requested.data : defaultYear(years);
    return { years, fy, act: await api.act(ctx.id, fy) };
  });
  if ("problem" in loaded) return <ApiProblem message={loaded.problem} />;
  const { years, fy, act } = loaded.data;
  const options = selectableYears([...years, fy]);
  const { projects, credits } = act;
  return (
    <>
      <CompanyHeader ctx={ctx} title="Targets, projects & credits" />
      <div className="mt-4">
        <YearTabs companyId={ctx.id} years={options} current={fy} path="/act" />
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <Card title="Targets" className="lg:col-span-2">
          {act.targets.length === 0 ? (
            <p className="text-sm text-gray-600">
              No targets yet. Add one on{" "}
              <Link className="underline" href={`/companies/${ctx.id}/scenarios`}>
                Scenarios
              </Link>
              : you choose the base year, target year and cut. The app never invents a pathway.
            </p>
          ) : (
            <ul className="divide-y divide-gray-100" data-testid="act-targets">
              {act.targets.map((t) => {
                const p = PROGRESS[t.progress.status];
                return (
                  <li key={t.id} className="py-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-gray-900">
                        {t.name} · {formatPct(t.reduction_pct)} by {t.target_year} vs {t.base_fy}
                      </span>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${p.style}`}>{p.label}</span>
                    </div>
                    {t.progress.status === "no_data" ? (
                      <p className="mt-1 text-xs text-gray-600">{t.progress.message}</p>
                    ) : (
                      <p className="mt-1 text-gray-700">
                        {t.progress.year}: {formatNumber(t.progress.actual_tco2e)} tCO2e against{" "}
                        {formatNumber(t.progress.expected_tco2e)} on your straight line. Still to cut to reach the target:{" "}
                        {formatNumber(t.progress.still_to_cut_tco2e)} tCO2e.
                      </p>
                    )}
                    {can(ctx.access.role, "admin") && (
                      <TargetDetailForm companyId={ctx.id} targetId={t.id} detail={t.detail} />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        <Card title="Reduction projects">
          <p className="text-sm text-gray-700" data-testid="act-committed">
            Planned, running and done: <strong>{formatNumber(projects.committed_tco2e_per_year)} tCO2e a year</strong>
            {projects.covered_pct != null &&
              ` · covers ${formatPct(projects.covered_pct)} of the ${formatNumber(projects.still_to_cut_tco2e)} tCO2e still to cut`}
          </p>
          {projects.projects.length === 0 ? (
            <p className="mt-3 text-sm text-gray-600">No projects yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-gray-100 text-sm" data-testid="act-projects">
              {projects.projects.map((pr) => (
                <li key={pr.id} className="py-2">
                  <span className="font-medium text-gray-900">{pr.name}</span>
                  <span className="text-gray-600">
                    {" "}
                    · {act.levers[pr.lever] ?? pr.lever} · Scope {pr.scope} · {PROJECT_STATUS_LABELS[pr.status]} ·{" "}
                    {formatNumber(pr.expected_tco2e_per_year)} tCO2e/yr
                    {pr.cost_inr_per_tco2e != null && ` · INR ${formatNumber(pr.cost_inr_per_tco2e, 0)} per tCO2e`}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-gray-500">
            Cost per tCO2e = (capex ÷ life − yearly saving) ÷ expected cut, shown only when you enter all three. Negative
            means the project saves money.
          </p>
          {can(ctx.access.role, "data_entry") && (
            <div className="mt-4 border-t border-gray-100 pt-4">
              <ProjectForm companyId={ctx.id} levers={act.levers} years={options} />
            </div>
          )}
        </Card>
        <Card title="Carbon credits">
          <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-900">{credits.message}</p>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-sm" data-testid="act-credits">
            <dt className="text-gray-600">Gross emissions {fy}</dt>
            <dd className="text-right tabular-nums">
              {credits.gross_tco2e == null ? "Incomplete" : `${formatNumber(credits.gross_tco2e)} tCO2e`}
            </dd>
            <dt className="text-gray-600">Credits retired for {fy}</dt>
            <dd className="text-right tabular-nums">{formatNumber(credits.retired_tco2e)} tCO2e</dd>
            <dt className="text-gray-600">of which removals</dt>
            <dd className="text-right tabular-nums">{formatNumber(credits.retired_removals_tco2e)} tCO2e</dd>
            <dt className="text-gray-600">Held (not retired)</dt>
            <dd className="text-right tabular-nums">{formatNumber(credits.held_tco2e)} tCO2e</dd>
          </dl>
          {credits.items.length > 0 && (
            <ul className="mt-3 divide-y divide-gray-100 text-xs">
              {credits.items.map((c) => (
                <li key={c.id} className="py-1">
                  {c.registry} · {c.project_name} · vintage {c.vintage} · {c.credit_type} ·{" "}
                  {formatNumber(c.quantity_tco2e)} tCO2e · {c.status === "retired" ? `retired for ${c.retired_fy}` : "held"}
                  {c.serial && ` · ${c.serial}`}
                </li>
              ))}
            </ul>
          )}
          {can(ctx.access.role, "approver") ? (
            <div className="mt-4 border-t border-gray-100 pt-4">
              <CreditForm companyId={ctx.id} years={options} />
            </div>
          ) : (
            <p className="mt-3 text-xs text-gray-500">Approvers and admins record credits.</p>
          )}
        </Card>
      </div>
    </>
  );
}

export default function ActPage({ params, searchParams }: PageProps<"/companies/[id]/act">) {
  return (
    <Suspense fallback={<p className="text-gray-500">Loading…</p>}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}
