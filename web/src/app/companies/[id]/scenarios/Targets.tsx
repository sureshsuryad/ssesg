"use client";

import { useActionState } from "react";

import { Field, FormMessage, Input, Select, SubmitButton } from "@/components/ui";
import { formatNumber, formatPct } from "@/lib/format";
import type { Target } from "@/lib/schemas";

import { addTarget, deleteTarget } from "./actions";

/** FY2025-26 -> 2026, the calendar year the API's pathway uses for that financial year. */
const fyEnd = (fy: string) => Number(fy.slice(2, 6)) + 1;

function TargetCard({ target, companyId, canManage }: { target: Target; companyId: number; canManage: boolean }) {
  const [state, action] = useActionState(deleteTarget, null);
  const latest = target.actuals[target.actuals.length - 1];
  const due = latest ? target.pathway.find((p) => p.year === fyEnd(latest.fy)) : undefined;
  const end = target.pathway[target.pathway.length - 1];
  const incomplete = !target.complete || target.actuals.some((a) => !a.complete);
  // Never judge progress on totals that leave out sources without an emission factor.
  const onTrack = latest && due && !incomplete ? latest.tco2e <= due.target_tco2e : null;

  return (
    <li className="rounded-lg border border-gray-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-medium text-gray-900">{target.name}</h3>
          <p className="mt-1 text-sm text-gray-600">
            Cut Scope 1 + 2 by {formatPct(target.reduction_pct, 0)} from {target.base_fy} (
            {formatNumber(target.base_tco2e)} tCO2e) to {end ? formatNumber(end.target_tco2e) : "–"} tCO2e by{" "}
            {target.target_year}.
          </p>
        </div>
        {onTrack !== null && (
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-medium ${
              onTrack ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"
            }`}
          >
            {onTrack ? "✓ On track" : "! Behind the pathway"}
          </span>
        )}
      </div>
      {incomplete && (
        <p className="mt-3 rounded-md bg-amber-50 p-3 text-sm text-amber-900">
          <span aria-hidden="true">! </span>
          Incomplete: some years use fuels or electricity with no emission factor in Settings yet
          {target.missing_factors.length > 0 && ` (${target.missing_factors.map((m) => m.label).join(", ")})`}, so
          progress is not judged.
        </p>
      )}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[28rem] text-right text-sm tabular-nums">
          <thead className="text-xs text-gray-600">
            <tr>
              <th className="p-2 text-left">Year</th>
              <th className="p-2">Pathway (tCO2e)</th>
              <th className="p-2">Actual (tCO2e)</th>
              <th className="p-2">Cut vs base</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {target.pathway.map((p) => {
              const actual = target.actuals.find((a) => fyEnd(a.fy) === p.year);
              return (
                <tr key={p.year}>
                  <td className="p-2 text-left">{p.year}</td>
                  <td className="p-2">{formatNumber(p.target_tco2e)}</td>
                  <td className="p-2">{actual ? formatNumber(actual.tco2e) : "Not reported"}</td>
                  <td className="p-2">{actual ? formatPct(actual.reduction_vs_base_pct) : "–"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {canManage && (
        <form action={action} className="mt-3 flex flex-wrap items-center gap-3">
          <input type="hidden" name="companyId" value={companyId} />
          <input type="hidden" name="targetId" value={target.id} />
          <SubmitButton variant="danger" busy="Removing…">
            Remove target
          </SubmitButton>
          <FormMessage state={state} />
        </form>
      )}
    </li>
  );
}

export function Targets({
  companyId,
  targets,
  years,
  canManage,
}: {
  companyId: number;
  targets: Target[];
  years: string[];
  canManage: boolean;
}) {
  const [state, action] = useActionState(addTarget, null);
  return (
    <div className="space-y-4">
      {targets.length === 0 ? (
        <p className="rounded-lg border border-dashed border-gray-300 bg-white p-6 text-gray-600">
          No reduction targets yet.
        </p>
      ) : (
        <ul className="space-y-4">
          {targets.map((t) => (
            <TargetCard key={t.id} target={t} companyId={companyId} canManage={canManage} />
          ))}
        </ul>
      )}
      {canManage && years.length > 0 && (
        <form action={action} className="rounded-lg border border-gray-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-gray-800">Add a target</h3>
          <input type="hidden" name="companyId" value={companyId} />
          <div className="mt-3 grid gap-4 sm:grid-cols-4">
            <div className="sm:col-span-4">
              <Field label="Name">
                <Input name="name" required minLength={3} placeholder="e.g. Halve Scope 1+2 by 2035" />
              </Field>
            </div>
            <Field label="Base year">
              <Select name="base_fy" defaultValue={years[0]}>
                {years.map((y) => (
                  <option key={y}>{y}</option>
                ))}
              </Select>
            </Field>
            <Field label="Target year">
              <Input name="target_year" type="number" min={2027} max={2070} defaultValue={2030} required />
            </Field>
            <Field label="Cut (%)">
              <Input name="reduction_pct" type="number" min={1} max={100} step="any" defaultValue={42} required />
            </Field>
          </div>
          <div className="mt-4 space-y-3">
            <FormMessage state={state} />
            <SubmitButton busy="Adding…">Add target</SubmitButton>
          </div>
        </form>
      )}
    </div>
  );
}
