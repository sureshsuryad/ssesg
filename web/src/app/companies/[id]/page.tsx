import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { Card } from "@/components/Card";
import { EmissionsTrendChart, type TrendPoint } from "@/components/EmissionsTrendChart";
import { GapList } from "@/components/GapList";
import { HomePanel } from "@/components/HomePanel";
import { MeterList } from "@/components/MeterList";
import { QualitySummary } from "@/components/QualitySummary";
import { ScoreCard } from "@/components/ScoreCard";
import { SetupBanner } from "@/components/SetupBanner";
import { StatTile } from "@/components/StatTile";
import { YearTabs } from "@/components/YearTabs";
import { ApiProblem } from "@/components/ApiProblem";
import { ApiError, NotFoundError, api } from "@/lib/api";
import {
  PILLAR_NAMES,
  describeChange,
  NOT_REPORTED,
  defaultYear,
  formatFactor,
  formatNumber,
  formatPct,
  frameworkLabel,
  percentChange,
} from "@/lib/format";
import { type Dashboard, type Emissions, fySchema } from "@/lib/schemas";

function pickYear(requested: string | string[] | undefined, years: string[]): string {
  const parsed = fySchema.safeParse(requested);
  if (parsed.success && years.includes(parsed.data)) return parsed.data;
  return years[years.length - 1];
}

async function Dashboard({
  params,
  searchParams,
}: Pick<PageProps<"/companies/[id]">, "params" | "searchParams">) {
  const { id: rawId } = await params;
  const id = Number(rawId);
  if (!Number.isInteger(id) || id < 1) notFound();

  let company, years, status, me;
  try {
    [company, years, me] = await Promise.all([api.company(id), api.years(id), api.me()]);
    status = await api.setupStatus(company.sector);
  } catch (e) {
    if (e instanceof NotFoundError) notFound();
    if (e instanceof ApiError) return <ApiProblem message={e.message} />;
    throw e;
  }

  const banner = <SetupBanner status={status} isAdmin={me.is_admin} />;

  if (years.length === 0) {
    return (
      <>
        {banner}
        <h1 className="text-2xl font-semibold text-gray-900">{company.name}</h1>
        <div className="mt-4">
          <HomePanel companyId={id} fy={defaultYear([])} />
        </div>
        <div className="mt-6 rounded-lg border border-dashed border-gray-300 bg-white p-6 text-gray-600">
          <p>
            No ESG data entered yet. Once ESG data is added for a financial year, the
            score, emissions and gaps appear here.
          </p>
          <p className="mt-2 text-sm">
            Value-chain (Scope 3) lines are kept on the{" "}
            <Link href={`/companies/${id}/scope3`} className="underline">
              Scope 3
            </Link>{" "}
            tab.
          </p>
          <Link
            href={`/companies/${id}/data`}
            className="mt-4 inline-block rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
          >
            Start data entry
          </Link>
        </div>
      </>
    );
  }

  const fy = pickYear((await searchParams).fy, years);
  let dash: Dashboard;
  let yearly: Emissions[];
  try {
    [dash, yearly] = await Promise.all([
      api.dashboard(id, fy),
      Promise.all(years.map((y) => api.emissions(id, y))),
    ]);
  } catch (e) {
    if (e instanceof ApiError) return <ApiProblem message={e.message} />;
    throw e;
  }

  const byYear = new Map(years.map((y, i) => [y, yearly[i]]));
  const current = byYear.get(fy)!;
  const prevFy = years[years.indexOf(fy) - 1];
  const prev = prevFy ? byYear.get(prevFy) : undefined;
  const change = (now: number, before: number | undefined) =>
    before == null ? null : describeChange(percentChange(now, before));
  const vsLabel = prevFy ? `vs ${prevFy}` : undefined;

  const trend: TrendPoint[] = years.map((y) => {
    const e = byYear.get(y)!;
    return { fy: y, scope1: e.scope1_tco2e, scope2: e.scope2_market_tco2e, total: e.total_tco2e };
  });
  const missing = current.missing_factors;
  const emissionsUnit = missing.length > 0 ? "tCO2e · incomplete" : "tCO2e";

  return (
    <>
      {banner}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">{company.name}</h1>
          <p className="mt-1 text-sm capitalize text-gray-600">
            {company.sector}
            {company.state && ` · ${company.state}`}
          </p>
        </div>
        <YearTabs companyId={id} years={years} current={fy} />
      </div>

      <div className="mt-4">
        <HomePanel companyId={id} fy={fy} />
      </div>
      <h2 id="numbers" className="sr-only">
        Numbers for {fy}
      </h2>
      <div className="grid gap-4 lg:grid-cols-3 [&>*]:min-w-0">
        <ScoreCard
          overall={dash.score.overall}
          band={dash.score.band}
          kpiCoveragePct={dash.score.kpi_coverage_pct}
          message={dash.score.configured ? null : dash.score.message}
        />
        <Card title="Pillar scores" className="lg:col-span-2">
          <MeterList
            label="Pillar scores out of 100"
            rows={(["E", "S", "G"] as const).map((p) => ({
              name: PILLAR_NAMES[p],
              value: dash.score.pillars[p],
            }))}
          />
          <p className="mt-4 text-xs text-gray-500">Each pillar is scored 0–100.</p>
        </Card>
      </div>

      <h2 className="mt-8 mb-3 text-lg font-semibold text-gray-900">Emissions</h2>
      {missing.length > 0 && (
        <p className="mb-4 rounded-md bg-amber-50 p-3 text-sm text-amber-900" data-testid="missing-factors">
          <span aria-hidden="true">! </span>
          Incomplete: there is no emission factor yet for {missing.map((m) => m.label).join(", ")}, so these totals
          leave them out. The platform admin enters factors in{" "}
          <Link href="/settings" className="font-medium underline">
            Settings
          </Link>
          .
        </p>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Scope 1"
          value={formatNumber(dash.emissions.scope1_tco2e)}
          unit={emissionsUnit}
          delta={change(dash.emissions.scope1_tco2e, prev?.scope1_tco2e)}
          deltaLabel={vsLabel}
          testId="scope1"
        />
        <StatTile
          label="Scope 2 (market-based)"
          value={formatNumber(dash.emissions.scope2_market_tco2e)}
          unit={emissionsUnit}
          delta={change(dash.emissions.scope2_market_tco2e, prev?.scope2_market_tco2e)}
          deltaLabel={vsLabel}
          testId="scope2"
        />
        <StatTile
          label="Total Scope 1 + 2"
          value={formatNumber(dash.emissions.total_tco2e)}
          unit={emissionsUnit}
          delta={describeChange(dash.emissions_yoy_pct)}
          deltaLabel={vsLabel}
          testId="total"
        />
        <StatTile
          label="Intensity"
          value={formatNumber(dash.emissions.intensity_t_per_inr_crore, 2)}
          unit="tCO2e / INR crore"
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card title="Emissions by year (tCO2e)" className="lg:col-span-2">
          <EmissionsTrendChart data={trend} />
        </Card>
        <Card title="Emissions details">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-gray-600">Scope 2 (location-based)</dt>
              <dd className="font-medium tabular-nums">
                {formatNumber(dash.emissions.scope2_location_tco2e)} t
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-gray-600">
                <Link href={`/companies/${id}/scope3?fy=${encodeURIComponent(dash.fy)}`} className="underline">
                  Scope 3 (value chain)
                </Link>
              </dt>
              <dd className="text-right font-medium tabular-nums" data-testid="dashboard-scope3">
                {!dash.scope3 || dash.scope3.entries === 0
                  ? NOT_REPORTED
                  : `${formatNumber(dash.scope3.total_tco2e)} t${dash.scope3.complete ? "" : " · incomplete"}`}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-gray-600">Renewable electricity</dt>
              <dd className="font-medium tabular-nums">
                {formatPct(dash.emissions.renewable_share_pct)}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-gray-600">Per employee</dt>
              <dd className="font-medium tabular-nums">
                {formatNumber(dash.emissions.intensity_t_per_employee, 2)} t
              </dd>
            </div>
          </dl>
          <p className="mt-4 text-xs text-gray-500">{dash.emissions.method}.</p>
          {current.lines.length > 0 && (
            <details className="mt-3 text-xs text-gray-600">
              <summary className="cursor-pointer font-medium text-gray-700">Emission factors used</summary>
              <ul className="mt-2 space-y-1">
                {current.lines.map((l) => (
                  <li key={l.metric}>
                    {l.label}: {formatFactor(l.factor)} {l.factor_unit}
                    {l.source && ` (${l.source}${l.factor_year ? `, ${l.factor_year}` : ""})`}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Card>
      </div>

      <div className="mt-8 grid gap-4 lg:grid-cols-3">
        <Card title="Top gaps pulling the score down" className="lg:col-span-2">
          <GapList gaps={dash.score.top_gaps} />
        </Card>
        <div className="space-y-4">
          <Card title="Data quality">
            <QualitySummary
              completenessPct={dash.quality.completeness_pct}
              errors={dash.quality.errors}
              warnings={dash.quality.warnings}
              readyToReport={dash.quality.ready_to_report}
            />
          </Card>
          {dash.evidence && dash.evidence.total > 0 && (
            <Card title="Evidence behind the numbers">
              <MeterList
                label="Share of values at each evidence level"
                rows={dash.evidence.levels.map((l) => ({
                  name: l.label,
                  value: l.share_pct,
                  display: `${l.count} · ${formatPct(l.share_pct)}`,
                }))}
              />
              <p className="mt-3 text-xs text-gray-600" data-testid="dashboard-evidence">
                {formatPct(dash.evidence.evidence_coverage_pct)} of values backed by a document;{" "}
                {dash.evidence.emission_inputs_evidenced} of {dash.evidence.emission_inputs} emission inputs.{" "}
                <Link href={`/companies/${id}/evidence?fy=${encodeURIComponent(dash.fy)}`} className="underline">
                  See what is missing
                </Link>
              </p>
            </Card>
          )}
          <Card title="Framework coverage">
            <MeterList
              label="Framework coverage"
              rows={Object.entries(dash.framework_coverage).map(([k, v]) => ({
                name: frameworkLabel(k),
                value: v,
                display: formatPct(v),
              }))}
            />
          </Card>
        </div>
      </div>
    </>
  );
}

export default function CompanyPage({ params, searchParams }: PageProps<"/companies/[id]">) {
  return (
    <Suspense fallback={<p className="text-gray-500">Loading… The server can take up to a minute to wake up.</p>}>
      <Dashboard params={params} searchParams={searchParams} />
    </Suspense>
  );
}
