"use client";

import { useRouter } from "next/navigation";
import { useActionState, useRef, useState, useTransition } from "react";

import { Card } from "@/components/Card";
import { Button, FormMessage, SubmitButton, inputClass } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import type { ActionState } from "@/lib/actionState";
import type { ImportResult } from "@/lib/schemas";

import { copyPreviousYear, runImport } from "./actions";

const ACTION_LABELS: Record<ImportResult["rows"][number]["action"], string> = {
  create: "New",
  update: "Changes",
  unchanged: "Same as now",
  locked: "Approved, locked",
};

/** Copy from last year and Excel import. Both save drafts that still need approval. */
export function FasterInput({ companyId, fy, previousFy }: { companyId: number; fy: string; previousFy: string }) {
  const router = useRouter();
  // After values are added, reload the entry form below with the new values (typing never does this).
  const reloadForm = () =>
    router.replace(`/companies/${companyId}/data?fy=${encodeURIComponent(fy)}&loaded=${Date.now()}`, { scroll: false });
  const [copyState, copyAction] = useActionState(async (prev: ActionState, form: FormData) => {
    const r = await copyPreviousYear(prev, form);
    if (r?.ok) reloadForm();
    return r;
  }, null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, start] = useTransition();

  const send = (save: boolean) => {
    const file = fileRef.current?.files?.[0];
    if (!file) return setMessage({ ok: false, message: "Choose the filled-in Excel or CSV file first." });
    const form = new FormData();
    form.set("companyId", String(companyId));
    form.set("fy", fy);
    form.set("file", file);
    if (save) form.set("save", "1");
    start(async () => {
      const r = await runImport(form);
      if (!r.ok) return setMessage({ ok: false, message: r.message });
      if (save) {
        setResult(null);
        if (fileRef.current) fileRef.current.value = "";
        reloadForm();
        setMessage({
          ok: true,
          message: `Saved ${r.data.saved} value${r.data.saved === 1 ? "" : "s"} as drafts for ${fy}. The file is kept as evidence. Send them for approval below.`,
        });
      } else {
        setResult(r.data);
        setMessage(null);
      }
    });
  };

  const toSave = result ? result.create + result.update : 0;
  const changed = result?.rows.filter((r) => r.action !== "unchanged") ?? [];

  return (
    <Card title={`Faster ways to fill ${fy}`}>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-gray-900">Fill from Excel</h3>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-gray-600">
            <li>
              <a
                href={`/companies/${companyId}/data/template?fy=${encodeURIComponent(fy)}`}
                className="font-medium text-emerald-800 underline"
                data-testid="import-template"
              >
                Download the template
              </a>{" "}
              (every metric, with what you have already entered for {fy}).
            </li>
            <li>Fill the value column. Your team can fill it offline.</li>
            <li>Upload it here. You see a check of every row before anything is saved.</li>
          </ol>
          <label className="block text-sm">
            <span className="font-medium text-gray-800">Filled-in file (.xlsx or .csv, max 4 MB)</span>
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              className={inputClass}
              onChange={() => {
                setResult(null);
                setMessage(null);
              }}
              data-testid="import-file"
            />
          </label>
          <Button type="button" variant="secondary" onClick={() => send(false)} disabled={pending}>
            {pending && !result ? "Checking…" : "Check file"}
          </Button>
          {message && <FormMessage state={message} />}
        </div>

        <form action={copyAction} className="space-y-3">
          <h3 className="text-sm font-semibold text-gray-900">Start from last year</h3>
          <p className="text-sm text-gray-600">
            Copies the values approved for {previousFy} into {fy} as drafts, only where {fy} has no value yet. Good
            for numbers that rarely change, such as policies, board size and headcount. Change what is different,
            then send for approval.
          </p>
          <input type="hidden" name="companyId" value={companyId} />
          <input type="hidden" name="fy" value={fy} />
          <SubmitButton variant="secondary" busy="Copying…">
            Copy approved {previousFy} values
          </SubmitButton>
          <FormMessage state={copyState} />
        </form>
      </div>

      {result && (
        <div className="mt-6 space-y-3" data-testid="import-preview">
          <p className="text-sm text-gray-800">
            <strong>{result.create}</strong> new, <strong>{result.update}</strong> changed,{" "}
            <strong>{result.unchanged}</strong> same as now
            {result.errors.length > 0 && (
              <>
                , <strong className="text-red-700">{result.errors.length} with errors</strong>
              </>
            )}
            .
          </p>
          {result.errors.length > 0 && (
            <div role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">
              <p className="font-medium">Fix these rows in the file and check it again. Nothing has been saved.</p>
              <ul className="mt-1 list-disc pl-5" data-testid="import-errors">
                {result.errors.map((e) => (
                  <li key={`${e.row}-${e.metric_code}`}>
                    Row {e.row}
                    {e.metric_code ? ` (${e.metric_code})` : ""}: {e.error}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {changed.length > 0 && (
            <div className="overflow-x-auto rounded-md border border-gray-200">
              <table className="min-w-full text-sm">
                <thead className="bg-gray-50 text-left text-xs text-gray-600">
                  <tr>
                    <th className="px-3 py-2">Row</th>
                    <th className="px-3 py-2">Metric</th>
                    <th className="px-3 py-2">Site</th>
                    <th className="px-3 py-2 text-right">Now</th>
                    <th className="px-3 py-2 text-right">From file</th>
                    <th className="px-3 py-2">What happens</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {changed.map((r) => (
                    <tr key={r.row}>
                      <td className="px-3 py-2 tabular-nums text-gray-500">{r.row}</td>
                      <td className="px-3 py-2">
                        {r.label} <span className="text-gray-500">({r.unit})</span>
                      </td>
                      <td className="px-3 py-2">{r.site ?? "Whole company"}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {r.old_value === null ? "Not reported" : formatNumber(r.old_value)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatNumber(r.value)}</td>
                      <td className="px-3 py-2">{ACTION_LABELS[r.action]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {result.errors.length === 0 && toSave > 0 && (
            <Button type="button" onClick={() => send(true)} disabled={pending} data-testid="import-save">
              {pending ? "Saving…" : `Save ${toSave} value${toSave === 1 ? "" : "s"} as draft`}
            </Button>
          )}
          {result.errors.length === 0 && toSave === 0 && (
            <p className="text-sm text-gray-600">
              Nothing to save: every filled row matches what is already entered.
            </p>
          )}
        </div>
      )}
    </Card>
  );
}
