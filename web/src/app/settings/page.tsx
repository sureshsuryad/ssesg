import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { ApiProblem } from "@/components/ApiProblem";
import { Card } from "@/components/Card";

import { FactorPack } from "./FactorPack";
import { api } from "@/lib/api";
import { fetchOr } from "@/lib/companyContext";
import { PILLAR_NAMES, formatFactor, formatNumber } from "@/lib/format";
import { PILLARS } from "@/lib/schemas";
import { HAZARD_LABELS } from "@/lib/settingsForm";
import { getToken } from "@/lib/session";

import {
  DeleteScenarioButton,
  DeleteScope3FactorButton,
  FactorRow,
  ScenarioForm,
  Scope3FactorForm,
  SectorForm,
} from "./SettingsForms";

const pick = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim().toLowerCase() : "");

async function Content({ searchParams }: Pick<PageProps<"/settings">, "searchParams">) {
  if (!(await getToken())) redirect("/login?next=/settings");
  const loaded = await fetchOr(() =>
    Promise.all([api.me(), api.settings(), api.kpis(), api.factorMetrics(), api.setupStatus(), api.settingsAudit(20), api.factorLibrary()]),
  );
  if ("problem" in loaded) return <ApiProblem message={loaded.problem} />;
  const [me, settings, kpis, factorMetrics, status, history, library] = loaded.data;
  const sp = await searchParams;
  const editSector = pick(sp.sector);
  const editScenario = pick(sp.scenario);
  const canEdit = me.is_admin;
  const sectors = Object.entries(settings.sectors).sort(([a], [b]) => a.localeCompare(b));
  const scenarios = Object.entries(settings.scenarios).sort(([a], [b]) => a.localeCompare(b));
  const scope3Factors = Object.entries(settings.scope3_factors).sort(([a], [b]) => a.localeCompare(b));

  return (
    <>
      <h1 className="text-2xl font-semibold text-gray-900">Settings</h1>
      <p className="mt-1 max-w-3xl text-gray-600">
        Every reference number the calculations use, with its source and year. Nothing is pre-filled: until a value
        is entered, the results that need it say what is missing instead of guessing. These settings are shared by
        every company.
      </p>
      {!canEdit && (
        <p className="mt-4 rounded-md bg-gray-100 p-3 text-sm text-gray-700">
          Only the platform admin can change Settings. You can see the values and their sources.
        </p>
      )}

      <nav aria-label="Setup steps" className="mt-6">
        <ol className="grid gap-3 sm:grid-cols-3">
          {status.steps.map((s, i) => (
            <li
              key={s.step}
              className={`rounded-lg border p-4 text-sm ${s.done ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50"}`}
            >
              <p className="font-medium text-gray-900">
                <span aria-hidden="true">{s.done ? "✓ " : `${i + 1}. `}</span>
                {s.step}
                <span className="sr-only">{s.done ? " (done)" : " (to do)"}</span>
              </p>
              <p className="mt-1 text-gray-700">{s.detail}</p>
            </li>
          ))}
        </ol>
      </nav>

      <div className="mt-8 space-y-8">
        {Object.entries(library.packs).map(([key, pack]) => (
          <Card key={key} title={`Quick start: ${pack.label}`}>
            <p className="mb-3 text-sm text-gray-600">
              Load the official published factors in one step. Each value is saved with its source and year, and you
              can change any of them below afterwards.
            </p>
            <FactorPack packKey={key} pack={pack} canEdit={canEdit} />
          </Card>
        ))}
        <Card title="1. Emission factors (kg CO2e per unit)">
          <p className="text-sm text-gray-600">
            Usual sources: the CEA CO2 Baseline Database for grid electricity, and the India GHG Program or IPCC for
            fuels. Renewable electricity is usually 0 under the market-based method.
          </p>
          <ul className="mt-2 divide-y divide-gray-100">
            {factorMetrics.map((m) => (
              <FactorRow
                key={m.metric_code}
                metric={m}
                stored={settings.emission_factors[m.metric_code]}
                canEdit={canEdit}
              />
            ))}
          </ul>
        </Card>

        <Card title="2. Sector weights and score benchmarks">
          {sectors.length === 0 ? (
            <p className="text-sm text-amber-900">No sector set up yet. Until one is, ESG scores cannot be calculated.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[30rem] text-sm">
                <thead className="text-left text-xs text-gray-600">
                  <tr>
                    <th className="py-1 pr-2 font-medium">Sector</th>
                    {PILLARS.map((p) => (
                      <th key={p} className="px-2 py-1 text-right font-medium">
                        {PILLAR_NAMES[p]}
                      </th>
                    ))}
                    <th className="px-2 py-1 text-right font-medium">KPIs scored</th>
                    <th className="py-1 pl-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {sectors.map(([name, cfg]) => (
                    <tr key={name} data-testid={`sector-${name}`}>
                      <td className="py-2 pr-2 font-medium capitalize text-gray-900">{name}</td>
                      {PILLARS.map((p) => (
                        <td key={p} className="px-2 py-2 text-right tabular-nums">
                          {formatNumber(cfg.weights[p] * 100, 1)}%
                        </td>
                      ))}
                      <td className="px-2 py-2 text-right tabular-nums">
                        {Object.keys(cfg.benchmarks).length} of {Object.keys(kpis).length}
                      </td>
                      <td className="py-2 pl-2 text-right">
                        <Link href={`/settings?sector=${encodeURIComponent(name)}#sector-form`} className="text-emerald-700 hover:underline">
                          {canEdit ? "Edit" : "View"}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {canEdit && (
            <div id="sector-form" className="mt-6 border-t border-gray-100 pt-5">
              <h3 className="mb-3 font-medium text-gray-900">
                {editSector && settings.sectors[editSector] ? `Edit sector "${editSector}"` : "Add a sector"}
              </h3>
              <p className="mb-4 text-sm text-gray-600">
                Calibrate worst and best against sector peers&apos; published BRSR reports.
              </p>
              <SectorForm kpis={kpis} sector={editSector} current={settings.sectors[editSector]} />
            </div>
          )}
          {!canEdit && editSector && settings.sectors[editSector] && (
            <div id="sector-form" className="mt-6 overflow-x-auto border-t border-gray-100 pt-5">
              <h3 className="mb-3 font-medium capitalize text-gray-900">{editSector} benchmarks</h3>
              <table className="w-full min-w-[30rem] text-sm tabular-nums">
                <thead className="text-left text-xs text-gray-600">
                  <tr>
                    <th className="py-1 font-medium">KPI</th>
                    <th className="py-1 text-right font-medium">Worst</th>
                    <th className="py-1 text-right font-medium">Best</th>
                    <th className="py-1 text-right font-medium">Weight</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {Object.entries(kpis).map(([code, k]) => {
                    const b = settings.sectors[editSector].benchmarks[code];
                    return (
                      <tr key={code}>
                        <td className="py-1.5">{k.label}</td>
                        <td className="py-1.5 text-right">{b ? formatNumber(b.worst, 2) : "Not entered"}</td>
                        <td className="py-1.5 text-right">{b ? formatNumber(b.best, 2) : "Not entered"}</td>
                        <td className="py-1.5 text-right">{b ? formatNumber(b.weight, 2) : "Not entered"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="3. Climate scenarios">
          {scenarios.length === 0 ? (
            <p className="text-sm text-amber-900">No scenario yet. Until one is added, scenario analysis cannot run.</p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {scenarios.map(([key, sc]) => (
                <li key={key} className="py-3" data-testid={`scenario-${key}`}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-medium text-gray-900">
                      {sc.label} <span className="text-xs font-normal text-gray-500">({key})</span>
                    </p>
                    {canEdit && (
                      <span className="flex items-center gap-3 text-sm">
                        <Link href={`/settings?scenario=${encodeURIComponent(key)}#scenario-form`} className="text-emerald-700 hover:underline">
                          Edit
                        </Link>
                        <DeleteScenarioButton scenarioKey={key} label={sc.label} />
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-600">Source: {sc.source}</p>
                  <div className="mt-2 overflow-x-auto">
                    <table className="w-full min-w-[28rem] text-right text-sm tabular-nums">
                      <thead className="text-xs text-gray-600">
                        <tr>
                          <th className="py-1 text-left font-medium">Year</th>
                          <th className="py-1 font-medium">Carbon price (INR/t)</th>
                          <th className="py-1 font-medium">Grid change</th>
                          <th className="py-1 font-medium">Physical risk</th>
                        </tr>
                      </thead>
                      <tbody>
                        {Object.keys(sc.carbon_price_inr_per_t)
                          .sort()
                          .map((y) => (
                            <tr key={y}>
                              <td className="py-1 text-left">{y}</td>
                              <td className="py-1">{formatNumber(sc.carbon_price_inr_per_t[y], 0)}</td>
                              <td className="py-1">{formatNumber(sc.grid_factor_change_pct[y], 1)}%</td>
                              <td className="py-1">{formatNumber(sc.physical_risk_pct_revenue[y], 2)}% of revenue</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                  {Object.keys(sc.hazard_uplift_pct).length > 0 && (
                    <p className="mt-1 text-xs text-gray-600">
                      Hazard uplift per site:{" "}
                      {Object.entries(sc.hazard_uplift_pct)
                        .map(([h, v]) => `${HAZARD_LABELS[h as keyof typeof HAZARD_LABELS] ?? h} ${formatNumber(v, 1)}%`)
                        .join(", ")}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
          {canEdit && (
            <div id="scenario-form" className="mt-6 border-t border-gray-100 pt-5">
              <h3 className="mb-3 font-medium text-gray-900">
                {editScenario && settings.scenarios[editScenario] ? `Edit "${settings.scenarios[editScenario].label}"` : "Add a scenario"}
              </h3>
              <p className="mb-4 text-sm text-gray-600">The NGFS Scenario Explorer is the usual source.</p>
              <ScenarioForm scenarioKey={editScenario} current={settings.scenarios[editScenario]} />
            </div>
          )}
        </Card>

        <Card title="4. Scope 3 factors (value chain)">
          <p className="mb-3 text-sm text-gray-600">
            Used on each company&apos;s Scope 3 page. Activity-based factors multiply a physical quantity (e.g.
            tonne-km); spend-based factors multiply money spent in INR and give a rough estimate. Supplier-specific
            figures need no factor.
          </p>
          {scope3Factors.length === 0 ? (
            <p className="text-sm text-amber-900">
              No Scope 3 factor yet. Companies can still enter supplier-specific figures.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[36rem] text-left text-sm" data-testid="scope3-factors">
                <thead className="text-xs text-gray-600">
                  <tr>
                    <th className="py-1 font-medium">Name (id)</th>
                    <th className="py-1 font-medium">Method</th>
                    <th className="py-1 text-right font-medium">kg CO2e per unit</th>
                    <th className="py-1 font-medium">Source</th>
                    {canEdit && <th className="py-1" />}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {scope3Factors.map(([key, f]) => (
                    <tr key={key}>
                      <td className="py-2">
                        {f.label} <span className="text-xs text-gray-500">({key})</span>
                      </td>
                      <td className="py-2">{f.method === "spend" ? "Spend-based" : "Activity-based"}</td>
                      <td className="py-2 text-right tabular-nums">
                        {formatFactor(f.value)} <span className="text-xs text-gray-500">/ {f.unit}</span>
                      </td>
                      <td className="py-2 text-gray-700">
                        {f.source}, {f.year}
                      </td>
                      {canEdit && (
                        <td className="py-2 text-right">
                          <DeleteScope3FactorButton factorKey={key} label={f.label} />
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {canEdit && (
            <div className="mt-6 border-t border-gray-100 pt-5">
              <h3 className="mb-3 font-medium text-gray-900">Add a Scope 3 factor</h3>
              <Scope3FactorForm />
            </div>
          )}
        </Card>

        <Card title="Recent changes to Settings">
          {history.length === 0 ? (
            <p className="text-sm text-gray-600">No changes yet.</p>
          ) : (
            <ul className="space-y-1 text-sm text-gray-700">
              {history.map((h) => (
                <li key={h.id}>
                  <span className="tabular-nums text-gray-500">{h.at.slice(0, 16).replace("T", " ")}</span> ·{" "}
                  {h.actor} {h.action === "delete" ? "removed" : "set"} {h.entity.replace("setting:", "").replace("_", " ")}{" "}
                  <span className="font-medium">{h.entity_id}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

export default function SettingsPage({ searchParams }: PageProps<"/settings">) {
  return (
    <Suspense fallback={<p className="text-gray-500">Loading settings…</p>}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
