"use client";

import { useState, useTransition } from "react";

import { FormMessage } from "@/components/ui";
import type { ActionState } from "@/lib/actionState";
import { formatNumber, STATUS_LABELS } from "@/lib/format";
import type { Monthly } from "@/lib/schemas";

import { addUpYear, saveMonths } from "./actions";

type Grid = Record<string, string[]>;

function initialGrid(sheet: Monthly): Grid {
  return Object.fromEntries(
    sheet.metrics.map((m) => [m.metric_code, m.months.map((x) => (x.value == null ? "" : String(x.value)))]),
  );
}

/**
 * Holds the save message outside the worksheet: the worksheet is re-created with fresh numbers after each
 * save (its key changes), and the message must survive that.
 */
export function MonthlyWorkspace({
  version,
  companyId,
  sheet,
  canEdit,
}: {
  version: string;
  companyId: number;
  sheet: Monthly;
  canEdit: boolean;
}) {
  const [state, setState] = useState<ActionState>(null);
  return <MonthlySheet key={version} companyId={companyId} sheet={sheet} canEdit={canEdit} state={state} setState={setState} />;
}

/**
 * Month-by-month worksheet. Typing only changes local state; nothing is sent until "Save months".
 * Values are shown in the metric's unit; a row's unit picker converts what you type (1 MWh = 1000 kWh).
 */
function MonthlySheet({
  companyId,
  sheet,
  canEdit,
  state,
  setState,
}: {
  companyId: number;
  sheet: Monthly;
  canEdit: boolean;
  state: ActionState;
  setState: (s: ActionState) => void;
}) {
  const [grid, setGrid] = useState<Grid>(() => initialGrid(sheet));
  const [unitOf, setUnitOf] = useState<Record<string, string>>(() =>
    Object.fromEntries(sheet.metrics.map((m) => [m.metric_code, m.unit])),
  );
  const [pending, start] = useTransition();
  const original = initialGrid(sheet);

  const changed = sheet.metrics.flatMap((m) =>
    grid[m.metric_code].flatMap((text, i) => {
      // Only cells the person changed are sent: saved months stay as they are when the unit is switched.
      if (text === original[m.metric_code][i]) return [];
      const value = text.trim() === "" ? null : Number(text);
      return [{ metric_code: m.metric_code, month: i + 1, value, unit: unitOf[m.metric_code] }];
    }),
  );
  const invalid = changed.some((c) => c.value !== null && (!Number.isFinite(c.value) || c.value < 0));

  const save = () =>
    start(async () => {
      if (invalid) {
        setState({ ok: false, message: "Use numbers of zero or more. Leave a month empty if you have no figure." });
        return;
      }
      setState(await saveMonths({ companyId, fy: sheet.fy, siteId: sheet.site_id, entries: changed }));
    });
  const addUp = (code: string) =>
    start(async () => {
      setState(await addUpYear({ companyId, fy: sheet.fy, siteId: sheet.site_id, metricCodes: [code] }));
    });

  return (
    <div className="space-y-3">
      <p className="text-xs text-gray-600">
        Saved months are shown in each metric&apos;s own unit. A unit you pick applies only to the numbers you type now
        (exact conversions such as 1 MWh = 1,000 kWh or 1 crore = 1,00,00,000 INR).
      </p>
      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="min-w-max text-sm" aria-label={`Monthly data for ${sheet.fy}`}>
          <thead className="bg-gray-50 text-left text-xs text-gray-600">
            <tr>
              <th scope="col" className="sticky left-0 bg-gray-50 px-3 py-2">
                Metric
              </th>
              <th scope="col" className="px-2 py-2">
                Unit
              </th>
              {sheet.months.map((m) => (
                <th key={m.month} scope="col" className="px-1 py-2 text-center">
                  {m.label}
                </th>
              ))}
              <th scope="col" className="px-3 py-2 text-right">
                Total so far
              </th>
              <th scope="col" className="px-3 py-2">
                Year
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {sheet.metrics.map((m) => {
              const locked = m.yearly?.status === "approved";
              const odd = new Map(m.unusual.map((u) => [u.month, u]));
              const editable = canEdit && !locked;
              return (
                <tr key={m.metric_code}>
                  <th scope="row" className="sticky left-0 bg-white px-3 py-2 text-left font-medium text-gray-900">
                    {m.label}
                  </th>
                  <td className="px-2 py-1">
                    <select
                      aria-label={`Unit for ${m.label}`}
                      value={unitOf[m.metric_code]}
                      disabled={!editable || m.units.length < 2}
                      onChange={(e) => setUnitOf({ ...unitOf, [m.metric_code]: e.target.value })}
                      className="rounded border border-gray-300 px-1 py-1 text-xs"
                    >
                      {m.units.map((u) => (
                        <option key={u}>{u}</option>
                      ))}
                    </select>
                  </td>
                  {sheet.months.map((mo, i) => (
                    <td key={mo.month} className="px-1 py-1">
                      <input
                        aria-label={`${m.label}, ${mo.label}`}
                        inputMode="decimal"
                        value={grid[m.metric_code][i]}
                        title={
                          odd.has(mo.month)
                            ? `Unusual: far from the other months (median ${formatNumber(odd.get(mo.month)!.median, 2)} ${m.unit}). Check the bill.`
                            : m.months[i].entered
                              ? `Typed as ${m.months[i].entered}`
                              : undefined
                        }
                        data-unusual={odd.has(mo.month) ? "true" : undefined}
                        disabled={!editable}
                        onChange={(e) => {
                          const row = [...grid[m.metric_code]];
                          row[i] = e.target.value;
                          setGrid({ ...grid, [m.metric_code]: row });
                        }}
                        className={`w-20 rounded border px-1 py-1 text-right tabular-nums disabled:bg-gray-50 ${
                          odd.has(mo.month) ? "border-amber-500 bg-amber-50" : "border-gray-300"
                        }`}
                      />
                    </td>
                  ))}
                  <td className="px-3 py-2 text-right tabular-nums" data-testid={`total-${m.metric_code}`}>
                    {m.rollup.total == null ? "—" : `${formatNumber(m.rollup.total, 2)} ${m.unit}`}
                    <span className="block text-xs text-gray-500">{m.rollup.filled} of 12 months</span>
                  </td>
                  <td className="px-3 py-2 text-xs">
                    {m.yearly ? (
                      <span>
                        {formatNumber(m.yearly.value, 2)} {m.unit} ·{" "}
                        {STATUS_LABELS[m.yearly.status as keyof typeof STATUS_LABELS] ?? m.yearly.status}
                      </span>
                    ) : (
                      <span className="text-gray-500">Not entered</span>
                    )}
                    {editable && (
                      <button
                        type="button"
                        disabled={pending || !m.rollup.complete}
                        title={m.rollup.complete ? undefined : `Missing: ${m.rollup.missing.join(", ")}`}
                        onClick={() => addUp(m.metric_code)}
                        className="mt-1 block rounded bg-emerald-50 px-2 py-1 font-medium text-emerald-800 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Add up to year
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {sheet.metrics.some((m) => m.unusual.length > 0) && (
        <p className="rounded-md bg-amber-50 p-2 text-sm text-amber-900" data-testid="unusual-months">
          ⚠{" "}
          {sheet.metrics
            .filter((m) => m.unusual.length > 0)
            .map((m) => `${m.label}: ${m.unusual.map((u) => sheet.months[u.month - 1].label).join(", ")}`)
            .join(" · ")}
          . {sheet.unusual_rule}
        </p>
      )}
      <FormMessage state={state} />
      {canEdit && (
        <button
          type="button"
          onClick={save}
          disabled={pending || changed.length === 0}
          className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
        >
          {pending ? "Saving…" : `Save months${changed.length ? ` (${changed.length})` : ""}`}
        </button>
      )}
    </div>
  );
}
