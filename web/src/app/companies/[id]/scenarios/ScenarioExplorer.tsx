"use client";

import { useEffect, useRef, useState, useTransition } from "react";

import { Card } from "@/components/Card";
import { ScenarioCostChart, scenarioColor } from "@/components/ScenarioCostChart";
import { formatInrCrore, formatNumber, formatPct } from "@/lib/format";
import type { ScenarioResult } from "@/lib/schemas";

import { type ScenarioInput, runScenario } from "./actions";

type Levers = Omit<ScenarioInput, "companyId" | "fy">;

function Slider({
  label,
  help,
  value,
  min,
  max,
  onChange,
  testId,
}: {
  label: string;
  help: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  testId: string;
}) {
  return (
    <label className="block text-sm">
      <span className="flex justify-between gap-2">
        <span className="font-medium text-gray-900">{label}</span>
        <span className="tabular-nums text-gray-900">{value}%</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-2 w-full accent-emerald-700"
        data-testid={testId}
      />
      <span className="block text-xs text-gray-500">{help}</span>
    </label>
  );
}

export function ScenarioExplorer({
  companyId,
  fy,
  initial,
  currentRenewablePct,
}: {
  companyId: number;
  fy: string;
  initial: ScenarioResult;
  currentRenewablePct: number | null;
}) {
  const baseRe = Math.round(currentRenewablePct ?? 0);
  const [levers, setLevers] = useState<Levers>({
    annualReductionPct: 0,
    renewableSharePct: null,
    efficiencyGainPct: 0,
    fuelToElectricPct: 0,
    kwhPerLitreReplaced: null,
  });
  const [result, setResult] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (levers.fuelToElectricPct > 0 && !levers.kwhPerLitreReplaced) {
      // The API needs this number to move diesel to electricity; it never assumes one.
      return;
    }
    const timer = setTimeout(() => {
      startTransition(async () => {
        const res = await runScenario({ companyId, fy, ...levers });
        if (res.ok) {
          setResult(res.result);
          setError(null);
        } else setError(res.message);
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [companyId, fy, levers]);

  const set = (patch: Partial<Levers>) => setLevers((l) => ({ ...l, ...patch }));
  const entries = Object.entries(result.scenarios);
  const series = entries.map(([key, s]) => ({
    key,
    label: s.label,
    points: s.rows.map((r) => ({ year: r.year, crore: r.total_climate_cost_inr / 1e7 })),
  }));
  const reduced = result.base_year_emissions_tco2e - result.after_levers_tco2e;

  return (
    <div className="grid gap-4 lg:grid-cols-3 [&>*]:min-w-0">
      <Card title="What-if levers">
        <div className="space-y-5">
          <Slider
            label="Yearly reduction"
            help={`Cut Scope 1 and 2 by this much every year after ${result.base_fy}.`}
            value={levers.annualReductionPct}
            min={0}
            max={20}
            onChange={(v) => set({ annualReductionPct: v })}
            testId="slider-reduction"
          />
          <Slider
            label="Renewable electricity share"
            help={`Today: ${formatPct(currentRenewablePct)}. Move to set a new share.`}
            value={levers.renewableSharePct ?? baseRe}
            min={0}
            max={100}
            onChange={(v) => set({ renewableSharePct: v })}
            testId="slider-renewable"
          />
          <Slider
            label="Energy efficiency gain"
            help="Less fuel and electricity for the same output."
            value={levers.efficiencyGainPct}
            min={0}
            max={50}
            onChange={(v) => set({ efficiencyGainPct: v })}
            testId="slider-efficiency"
          />
          <Slider
            label="Diesel switched to electric"
            help="Share of diesel use replaced by grid electricity."
            value={levers.fuelToElectricPct}
            min={0}
            max={100}
            onChange={(v) => set({ fuelToElectricPct: v })}
            testId="slider-electric"
          />
          {levers.fuelToElectricPct > 0 && (
            <label className="block text-sm">
              <span className="font-medium text-gray-900">Electricity per litre of diesel replaced (kWh)</span>
              <input
                type="number"
                inputMode="decimal"
                min={0.1}
                max={100}
                step={0.1}
                value={levers.kwhPerLitreReplaced ?? ""}
                onChange={(e) => {
                  const v = e.target.valueAsNumber;
                  set({ kwhPerLitreReplaced: Number.isFinite(v) && v > 0 ? v : null });
                }}
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2"
                data-testid="kwh-per-litre"
              />
              <span className="block text-xs text-gray-500">
                {levers.kwhPerLitreReplaced
                  ? "From your equipment supplier or energy audit."
                  : "Enter this to see the effect of switching. Take it from your equipment supplier or energy audit; ESG Compass does not assume a value."}
              </span>
            </label>
          )}
          <button
            type="button"
            className="text-sm text-emerald-700 hover:underline"
            onClick={() =>
              setLevers({
                annualReductionPct: 0,
                renewableSharePct: null,
                efficiencyGainPct: 0,
                fuelToElectricPct: 0,
                kwhPerLitreReplaced: null,
              })
            }
          >
            Reset levers
          </button>
        </div>
      </Card>

      <div className="space-y-4 lg:col-span-2">
        <Card title="Summary">
          <p className="text-gray-900" data-testid="scenario-headline" aria-live="polite">
            {result.headline}
          </p>
          <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-gray-600">Emissions today ({fy})</dt>
              <dd className="font-medium tabular-nums">{formatNumber(result.base_year_emissions_tco2e)} tCO2e</dd>
            </div>
            <div>
              <dt className="text-gray-600">After levers</dt>
              <dd className="font-medium tabular-nums" data-testid="after-levers">
                {formatNumber(result.after_levers_tco2e)} tCO2e
              </dd>
            </div>
            <div>
              <dt className="text-gray-600">Cut from levers</dt>
              <dd className="font-medium tabular-nums">{formatNumber(reduced)} tCO2e</dd>
            </div>
          </dl>
          <p className="mt-3 text-xs text-gray-500">
            {pending ? "Recalculating…" : result.note} Physical-risk costs include the hazard uplifts of your sites.
          </p>
          {error && (
            <p role="alert" className="mt-3 rounded-md bg-red-50 p-3 text-sm text-red-800">
              {error}
            </p>
          )}
          <p className="mt-3 text-xs text-gray-500">
            Scenario inputs from Settings:{" "}
            {entries.map(([, s]) => `${s.label} (${s.source ?? "no source given"})`).join("; ")}.
          </p>
        </Card>

        <Card title="Total climate cost per year (INR crore): carbon cost + physical risk">
          <ScenarioCostChart series={series} />
        </Card>
      </div>

      <div className="space-y-4 lg:col-span-3">
        {entries.map(([key, s]) => (
          <Card key={key} title={s.label}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[44rem] text-right text-sm tabular-nums" data-testid={`table-${key}`}>
                <caption className="sr-only">{s.label}: projected emissions and costs</caption>
                <thead className="text-xs text-gray-600">
                  <tr>
                    <th className="p-2 text-left">
                      <span
                        aria-hidden="true"
                        className="mr-2 inline-block h-2.5 w-2.5 rounded-full"
                        style={{ background: scenarioColor(key, entries.map(([k]) => k)) }}
                      />
                      Year
                    </th>
                    <th className="p-2">Emissions (tCO2e)</th>
                    <th className="p-2">Carbon price (INR/t)</th>
                    <th className="p-2">Carbon cost</th>
                    <th className="p-2">Physical risk</th>
                    <th className="p-2">Total</th>
                    <th className="p-2">% of EBITDA</th>
                    <th className="p-2">Saving vs no action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {s.rows.map((r) => (
                    <tr key={r.year}>
                      <td className="p-2 text-left font-medium">{r.year}</td>
                      <td className="p-2">{formatNumber(r.emissions_tco2e)}</td>
                      <td className="p-2">{formatNumber(r.carbon_price_inr_per_t, 0)}</td>
                      <td className="p-2">{formatInrCrore(r.carbon_cost_inr)}</td>
                      <td className="p-2">{formatInrCrore(r.physical_risk_cost_inr)}</td>
                      <td className="p-2 font-medium">{formatInrCrore(r.total_climate_cost_inr)}</td>
                      <td className="p-2">{formatPct(r.pct_of_ebitda, 2)}</td>
                      <td className="p-2">{formatInrCrore(r.saving_vs_no_action_inr)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
