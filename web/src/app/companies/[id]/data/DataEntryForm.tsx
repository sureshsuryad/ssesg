"use client";

import { useActionState, useState } from "react";

import { EvidenceBadge } from "@/components/EvidenceBadge";
import { StatusBadge } from "@/components/StatusBadge";
import { FormMessage, SubmitButton, inputClass } from "@/components/ui";
import { formatInrCrore, formatNumber } from "@/lib/format";
import type { EvidenceLevel, Metric, MetricValue } from "@/lib/schemas";

import { saveData, submitForApproval } from "./actions";

const PILLARS = [
  { key: "E", label: "Environment" },
  { key: "S", label: "Social" },
  { key: "G", label: "Governance" },
  { key: "F", label: "Financials" },
] as const;

const UNIT_LABELS: Record<string, string> = {
  INR: "INR",
  kWh: "kWh",
  litre: "litres",
  kg: "kg",
  m3: "m³",
  tonne: "tonnes",
  kL: "kL",
  count: "number",
  "%": "%",
  rate: "per million hours",
  hours: "hours",
  ratio: "ratio (women ÷ men)",
  bool: "yes / no",
};

function display(value: number | undefined): string {
  return value === undefined ? "" : String(value);
}

export function DataEntryForm({
  companyId,
  fy,
  metrics,
  values,
  levels,
  canEdit,
}: {
  companyId: number;
  fy: string;
  metrics: Metric[];
  values: MetricValue[];
  /** Evidence level of each value, by value id (from the API). */
  levels: Record<number, EvidenceLevel>;
  canEdit: boolean;
}) {
  const [tab, setTab] = useState<(typeof PILLARS)[number]["key"]>("E");
  const [saveState, saveAction] = useActionState(saveData, null);
  const [submitState, submitAction] = useActionState(submitForApproval, null);
  const byCode = new Map(values.filter((v) => v.site_id === null).map((v) => [v.metric_code, v]));

  const filled = metrics.filter((m) => byCode.has(m.code)).length;
  const requiredMissing = metrics.filter((m) => m.required && !byCode.has(m.code));
  const toSubmit = values.filter((v) => v.status === "draft" || v.status === "rejected");
  const pct = metrics.length ? Math.round((filled / metrics.length) * 100) : 0;

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-gray-200 bg-white p-5" aria-label="Progress">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
          <p className="font-medium text-gray-900">
            {filled} of {metrics.length} fields filled for {fy}
          </p>
          <p className="text-gray-600">
            {requiredMissing.length === 0
              ? "All required fields filled"
              : `${requiredMissing.length} required field${requiredMissing.length === 1 ? "" : "s"} missing`}
          </p>
        </div>
        <div
          className="mt-3 h-2 rounded-full bg-gray-100"
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Fields filled"
        >
          <div className="h-2 rounded-full bg-emerald-600" style={{ width: `${pct}%` }} />
        </div>
      </section>

      <form action={saveAction}>
        <input type="hidden" name="companyId" value={companyId} />
        <input type="hidden" name="fy" value={fy} />

        <div role="tablist" aria-label="Data category" className="flex flex-wrap gap-2">
          {PILLARS.map((p) => {
            const count = metrics.filter((m) => m.pillar === p.key).length;
            const done = metrics.filter((m) => m.pillar === p.key && byCode.has(m.code)).length;
            return (
              <button
                key={p.key}
                type="button"
                role="tab"
                aria-selected={tab === p.key}
                onClick={() => setTab(p.key)}
                className={`rounded-md border px-3 py-1.5 text-sm font-medium ${
                  tab === p.key
                    ? "border-emerald-700 bg-emerald-700 text-white"
                    : "border-gray-300 bg-white text-gray-700 hover:border-emerald-700"
                }`}
              >
                {p.label}{" "}
                <span className={tab === p.key ? "text-emerald-100" : "text-gray-500"}>
                  {done}/{count}
                </span>
              </button>
            );
          })}
        </div>

        {PILLARS.map((p) => (
          // Every tab stays in the form (hidden, not removed) so switching tabs never loses typed values.
          <div key={p.key} role="tabpanel" hidden={tab !== p.key} className="mt-4">
            <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white">
              {metrics
                .filter((m) => m.pillar === p.key)
                .map((m) => (
                  <MetricRow key={m.code} metric={m} current={byCode.get(m.code)} levels={levels} canEdit={canEdit} />
                ))}
            </ul>
          </div>
        ))}

        {canEdit && (
          <div className="sticky bottom-0 mt-4 space-y-3 border-t border-gray-200 bg-gray-50/95 py-4 backdrop-blur">
            <FormMessage state={saveState} />
            <div className="flex flex-wrap items-center gap-3">
              <SubmitButton busy="Saving…">Save as draft</SubmitButton>
              <span className="text-xs text-gray-600">Only changed fields are saved. Approved values are locked.</span>
            </div>
          </div>
        )}
      </form>

      {canEdit && (
        <form action={submitAction} className="rounded-lg border border-gray-200 bg-white p-5">
          <input type="hidden" name="companyId" value={companyId} />
          <input type="hidden" name="fy" value={fy} />
          {toSubmit.map((v) => (
            <input key={v.id} type="hidden" name="id" value={v.id} />
          ))}
          <h2 className="text-sm font-semibold text-gray-800">Send for approval</h2>
          <p className="mt-1 text-sm text-gray-600">
            {toSubmit.length === 0
              ? "No drafts waiting. Save some values first."
              : `${toSubmit.length} draft or rejected value${toSubmit.length === 1 ? "" : "s"} ready to send. A colleague with the approver role must approve them; you cannot approve your own entries.`}
          </p>
          <div className="mt-3 space-y-3">
            <FormMessage state={submitState} />
            <SubmitButton busy="Sending…" disabled={toSubmit.length === 0} variant="secondary">
              Submit {toSubmit.length || ""} for approval
            </SubmitButton>
          </div>
        </form>
      )}
    </div>
  );
}

function MetricRow({
  metric,
  current,
  levels,
  canEdit,
}: {
  metric: Metric;
  current?: MetricValue;
  levels: Record<number, EvidenceLevel>;
  canEdit: boolean;
}) {
  const level = current ? levels[current.id] : undefined;
  const locked = current?.status === "approved" || current?.status === "submitted";
  const [typed, setTyped] = useState(display(current?.value));
  const id = `m-${metric.code}`;
  const typedNumber = Number(typed.replaceAll(",", ""));
  const refs = [
    metric.brsr && `BRSR: ${metric.brsr}`,
    metric.brsr_core && `BRSR Core: ${metric.brsr_core}`,
    metric.gri && `GRI ${metric.gri}`,
    metric.tcfd && `TCFD: ${metric.tcfd}`,
  ].filter(Boolean);

  return (
    <li className="grid gap-2 p-4 sm:grid-cols-[1fr_16rem] sm:items-start">
      <div>
        <label htmlFor={id} className="text-sm font-medium text-gray-900">
          {metric.label}
          {metric.required && <span className="ml-1 text-red-700" aria-label="required">*</span>}
        </label>
        <p className="mt-0.5 text-xs text-gray-500">
          Unit: {UNIT_LABELS[metric.unit] ?? metric.unit}
          {current && (
            <>
              {" · "}
              <StatusBadge status={current.status} />
              <span className="ml-1">by {current.updated_by}</span>
              {current.entry_method === "ai_extracted" && <span className="ml-1">(read from a document)</span>}
              {level && (
                <>
                  {" "}
                  <EvidenceBadge level={level} />
                </>
              )}
            </>
          )}
        </p>
        {refs.length > 0 && (
          <details className="mt-1 text-xs text-gray-500">
            <summary className="cursor-pointer text-emerald-700">Framework references</summary>
            <ul className="mt-1 list-disc pl-5">
              {refs.map((r) => (
                <li key={r as string}>{r}</li>
              ))}
            </ul>
          </details>
        )}
      </div>
      <div>
        <input type="hidden" name={`original:${metric.code}`} value={display(current?.value)} />
        {metric.unit === "bool" ? (
          <select
            id={id}
            name={`value:${metric.code}`}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            disabled={!canEdit || locked}
            className={inputClass}
          >
            <option value="">Not reported</option>
            <option value="1">Yes</option>
            <option value="0">No</option>
          </select>
        ) : (
          <input
            id={id}
            name={`value:${metric.code}`}
            inputMode="decimal"
            type="number"
            min={0}
            max={metric.unit === "%" ? 100 : undefined}
            step="any"
            placeholder={canEdit && !locked ? "Not reported" : undefined}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            disabled={!canEdit || locked}
            className={`${inputClass} text-right tabular-nums`}
          />
        )}
        {!canEdit && !current && <p className="mt-1 text-right text-xs text-gray-500">Not reported</p>}
        {metric.unit === "INR" && typed !== "" && Number.isFinite(typedNumber) && (
          <p className="mt-1 text-right text-xs text-gray-500">{formatInrCrore(typedNumber)}</p>
        )}
        {metric.unit !== "INR" && metric.unit !== "bool" && typed !== "" && typedNumber >= 1000 && (
          <p className="mt-1 text-right text-xs text-gray-500">{formatNumber(typedNumber, 0)}</p>
        )}
        {canEdit && current?.status === "approved" && (
          <p className="mt-1 text-right text-xs text-gray-500">Locked. An approver must reject it to change it.</p>
        )}
      </div>
    </li>
  );
}
