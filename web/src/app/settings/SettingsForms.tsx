"use client";

import { useActionState } from "react";

import { Button, Field, FormMessage, Input, SubmitButton, useSubmitKeepingValues } from "@/components/ui";
import { PILLAR_NAMES, formatFactor } from "@/lib/format";
import {
  type FactorMetric,
  HAZARDS,
  type KpiDefinitions,
  PILLARS,
  type ScenarioSettings,
  type SectorSettings,
  type StoredFactor,
} from "@/lib/schemas";
import { HAZARD_LABELS, SCENARIO_YEAR_ROWS } from "@/lib/settingsForm";

import {
  deleteFactor,
  deleteScenario,
  deleteScope3Factor,
  saveFactor,
  saveScenario,
  saveScope3Factor,
  saveSector,
} from "./actions";

const small = "w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm tabular-nums";

/** One emission factor: shows the stored value, and lets the platform admin enter or change it. */
export function FactorRow({
  metric,
  stored,
  canEdit,
}: {
  metric: FactorMetric;
  stored: StoredFactor | undefined;
  canEdit: boolean;
}) {
  const [state, action] = useActionState(saveFactor, null);
  const save = useSubmitKeepingValues(action);
  const [removeState, removeAction] = useActionState(deleteFactor, null);
  const id = `factor-${metric.metric_code}`;
  return (
    <li className="py-4" data-testid={id}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-medium text-gray-900">
          {metric.label} <span className="text-xs font-normal text-gray-500">Scope {metric.scope}</span>
        </p>
        <p className="text-sm text-gray-700">
          {stored ? (
            <>
              <span className="font-medium tabular-nums">{formatFactor(stored.value)}</span> {stored.unit} ·{" "}
              {stored.source}, {stored.year}
            </>
          ) : (
            <span className="font-medium text-amber-800">Not entered</span>
          )}
        </p>
      </div>
      {canEdit && (
        <>
          <form onSubmit={save.onSubmit} className="mt-2 grid gap-2 sm:grid-cols-[8rem_1fr_6rem_auto] sm:items-end">
            <input type="hidden" name="metric_code" value={metric.metric_code} />
            <label className="block text-xs text-gray-600">
              {metric.factor_unit}
              <input
                name="value"
                type="number"
                inputMode="decimal"
                step="any"
                min={0}
                required
                defaultValue={stored?.value}
                className={small}
                aria-label={`${metric.label} factor in ${metric.factor_unit}`}
              />
            </label>
            <label className="block text-xs text-gray-600">
              Source
              <input
                name="source"
                required
                minLength={3}
                maxLength={200}
                defaultValue={stored?.source}
                className={small}
                aria-label={`${metric.label} source`}
              />
            </label>
            <label className="block text-xs text-gray-600">
              Year
              <input
                name="year"
                type="number"
                min={2000}
                max={2100}
                required
                defaultValue={stored?.year}
                className={small}
                aria-label={`${metric.label} year`}
              />
            </label>
            <SubmitButton busy="Saving…" variant="secondary" pending={save.pending}>
              Save
            </SubmitButton>
          </form>
          {stored && (
            <form action={removeAction} className="mt-1">
              <input type="hidden" name="metric_code" value={metric.metric_code} />
              <button type="submit" className="text-xs text-red-700 hover:underline">
                Remove this factor
              </button>
            </form>
          )}
          <div className="mt-2 empty:hidden">
            <FormMessage state={state ?? removeState} />
          </div>
        </>
      )}
    </li>
  );
}

/** Pillar weights and the worst / best / weight of every KPI for one sector. */
export function SectorForm({
  kpis,
  sector,
  current,
}: {
  kpis: KpiDefinitions;
  sector: string;
  current: SectorSettings | undefined;
}) {
  const [state, action] = useActionState(saveSector, null);
  const save = useSubmitKeepingValues(action);
  const codes = Object.keys(kpis);
  return (
    <form onSubmit={save.onSubmit} className="space-y-5" key={sector}>
      <input type="hidden" name="kpi_codes" value={JSON.stringify(codes)} />
      <Field label="Sector name" hint="Lower case, e.g. manufacturing. Companies with this sector use these settings.">
        <Input name="sector" required minLength={2} maxLength={50} defaultValue={sector} />
      </Field>
      <fieldset className="min-w-0">
        <legend className="text-sm font-medium text-gray-800">How much each pillar counts (%, must add up to 100)</legend>
        <div className="mt-2 grid grid-cols-3 gap-3">
          {PILLARS.map((p) => (
            <label key={p} className="block text-xs text-gray-600">
              {PILLAR_NAMES[p]}
              <input
                name={`weight_${p}`}
                type="number"
                inputMode="decimal"
                step="any"
                min={0}
                max={100}
                required
                defaultValue={current ? Math.round(current.weights[p] * 1000) / 10 : undefined}
                className={small}
              />
            </label>
          ))}
        </div>
      </fieldset>
      {PILLARS.map((p) => (
        <fieldset key={p} className="min-w-0">
          <legend className="text-sm font-medium text-gray-800">{PILLAR_NAMES[p]} KPIs</legend>
          <p className="mt-1 text-xs text-gray-500">
            Worst scores 0 and best scores 100. Weight is the KPI&apos;s share within its pillar. Leave all three blank
            to leave a KPI out.
          </p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[34rem] text-sm">
              <thead className="text-left text-xs text-gray-600">
                <tr>
                  <th className="py-1 pr-2 font-medium">KPI</th>
                  <th className="w-24 px-1 py-1 font-medium">Worst</th>
                  <th className="w-24 px-1 py-1 font-medium">Best</th>
                  <th className="w-24 px-1 py-1 font-medium">Weight</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {codes
                  .filter((c) => kpis[c].pillar === p)
                  .map((c) => {
                    const b = current?.benchmarks[c];
                    return (
                      <tr key={c}>
                        <td className="py-1.5 pr-2 text-gray-800">
                          {kpis[c].label}
                          <input type="hidden" name={`${c}_label`} value={kpis[c].label} />
                        </td>
                        {(["worst", "best", "weight"] as const).map((f) => (
                          <td key={f} className="px-1 py-1.5">
                            <input
                              name={`${c}_${f}`}
                              type="number"
                              inputMode="decimal"
                              step="any"
                              defaultValue={b?.[f]}
                              aria-label={`${kpis[c].label}: ${f}`}
                              className={small}
                            />
                          </td>
                        ))}
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </fieldset>
      ))}
      <FormMessage state={state} />
      <SubmitButton busy="Saving…" pending={save.pending}>
        Save sector
      </SubmitButton>
    </form>
  );
}

/** One climate scenario: name, source, values per year and hazard uplifts. */
export function ScenarioForm({ scenarioKey, current }: { scenarioKey: string; current: ScenarioSettings | undefined }) {
  const [state, action] = useActionState(saveScenario, null);
  const save = useSubmitKeepingValues(action);
  const years = current ? Object.keys(current.carbon_price_inr_per_t).sort() : [];
  return (
    <form onSubmit={save.onSubmit} className="space-y-5" key={scenarioKey}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Short name" hint="Used as the key, e.g. net_zero_2050. Saving with an existing name replaces it.">
          <Input name="key" required minLength={2} maxLength={40} defaultValue={scenarioKey} />
        </Field>
        <Field label="Full name" hint="Shown on charts and in the TCFD report.">
          <Input name="label" required minLength={3} maxLength={100} defaultValue={current?.label} />
        </Field>
      </div>
      <Field label="Source" hint="Where these numbers come from, e.g. NGFS Phase V Scenario Explorer, Net Zero 2050.">
        <Input name="source" required minLength={3} maxLength={200} defaultValue={current?.source} />
      </Field>
      <fieldset className="min-w-0">
        <legend className="text-sm font-medium text-gray-800">Values per year (leave unused rows blank)</legend>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[34rem] text-sm">
            <thead className="text-left text-xs text-gray-600">
              <tr>
                <th className="w-24 px-1 py-1 font-medium">Year</th>
                <th className="px-1 py-1 font-medium">Carbon price (INR per tCO2e)</th>
                <th className="px-1 py-1 font-medium">Grid factor change vs today (%)</th>
                <th className="px-1 py-1 font-medium">Physical risk cost (% of revenue)</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: SCENARIO_YEAR_ROWS }, (_, i) => {
                const y = years[i];
                return (
                  <tr key={i}>
                    <td className="px-1 py-1">
                      <input name={`year_${i}`} type="number" min={2020} max={2100} defaultValue={y} aria-label={`Row ${i + 1} year`} className={small} />
                    </td>
                    <td className="px-1 py-1">
                      <input name={`price_${i}`} type="number" step="any" min={0} defaultValue={y ? current?.carbon_price_inr_per_t[y] : undefined} aria-label={`Row ${i + 1} carbon price`} className={small} />
                    </td>
                    <td className="px-1 py-1">
                      <input name={`grid_${i}`} type="number" step="any" min={-100} defaultValue={y ? current?.grid_factor_change_pct[y] : undefined} aria-label={`Row ${i + 1} grid factor change`} className={small} />
                    </td>
                    <td className="px-1 py-1">
                      <input name={`physical_${i}`} type="number" step="any" min={0} defaultValue={y ? current?.physical_risk_pct_revenue[y] : undefined} aria-label={`Row ${i + 1} physical risk`} className={small} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-1 text-xs text-gray-500">
          A grid factor change of -30 means the grid emits 30% less per kWh than your current factor.
        </p>
      </fieldset>
      <fieldset className="min-w-0">
        <legend className="text-sm font-medium text-gray-800">
          Extra physical risk per site with each hazard (%, optional)
        </legend>
        <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {HAZARDS.map((h) => (
            <label key={h} className="block text-xs text-gray-600">
              {HAZARD_LABELS[h]}
              <input name={`hazard_${h}`} type="number" step="any" min={0} defaultValue={current?.hazard_uplift_pct[h]} className={small} />
            </label>
          ))}
        </div>
      </fieldset>
      <FormMessage state={state} />
      <SubmitButton busy="Saving…" pending={save.pending}>
        Save scenario
      </SubmitButton>
    </form>
  );
}

export function DeleteScenarioButton({ scenarioKey, label }: { scenarioKey: string; label: string }) {
  const [state, action] = useActionState(deleteScenario, null);
  return (
    <form action={action} className="inline">
      <input type="hidden" name="key" value={scenarioKey} />
      <Button type="submit" variant="danger" className="px-2 py-1 text-xs" aria-label={`Delete ${label}`}>
        Delete
      </Button>
      {state && !state.ok && <span className="ml-2 text-xs text-red-700">{state.message}</span>}
    </form>
  );
}

/** Adds or replaces one Scope 3 factor. Using an existing id replaces that factor. */
export function Scope3FactorForm() {
  const [state, action] = useActionState(saveScope3Factor, null);
  const save = useSubmitKeepingValues(action);
  return (
    <form key={state?.ok ? state.message : "s3-factor"} onSubmit={save.onSubmit} className="space-y-3" data-testid="scope3-factor-form">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Short id" hint="Lower case, e.g. road_freight_tkm. Use an existing id to replace it.">
          <Input name="key" required maxLength={60} />
        </Field>
        <Field label="Name">
          <Input name="label" required maxLength={120} placeholder="e.g. Road freight, diesel truck" />
        </Field>
        <Field label="Method">
          <select name="method" required defaultValue="activity" className={small}>
            <option value="activity">Activity-based (per physical unit)</option>
            <option value="spend">Spend-based (per INR)</option>
          </select>
        </Field>
        <Field label="Unit of the quantity" hint="tonne-km, kg, kWh, passenger-km… Spend-based: INR">
          <Input name="unit" required maxLength={30} />
        </Field>
        <Field label="Factor (kg CO2e per unit)">
          <Input name="value" required inputMode="decimal" />
        </Field>
        <Field label="Year of the source">
          <Input name="year" required inputMode="numeric" />
        </Field>
      </div>
      <Field label="Source" hint="Where the factor comes from, e.g. the publication and table">
        <Input name="source" required maxLength={200} />
      </Field>
      <FormMessage state={state} />
      <SubmitButton busy="Saving…" pending={save.pending}>
        Save Scope 3 factor
      </SubmitButton>
    </form>
  );
}

export function DeleteScope3FactorButton({ factorKey, label }: { factorKey: string; label: string }) {
  const [state, action] = useActionState(deleteScope3Factor, null);
  return (
    <form action={action} className="inline">
      <input type="hidden" name="key" value={factorKey} />
      <Button type="submit" variant="danger" className="px-2 py-1 text-xs" aria-label={`Delete ${label}`}>
        Delete
      </Button>
      {state && !state.ok && <span className="ml-2 text-xs text-red-700">{state.message}</span>}
    </form>
  );
}
