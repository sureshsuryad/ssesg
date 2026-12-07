"use client";

import { useActionState, useState } from "react";

import { StatusBadge } from "@/components/StatusBadge";
import { Field, FormMessage, SubmitButton, inputClass } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import type { MetricValue } from "@/lib/schemas";

import { decide } from "./actions";

export type Row = MetricValue & { label: string; unitLabel: string };

export function ApprovalQueue({
  companyId,
  rows,
  me,
  mode,
}: {
  companyId: number;
  rows: Row[];
  me: string | null;
  mode: "pending" | "approved";
}) {
  const [state, action] = useActionState(decide, null);
  const selectable = rows.filter((r) => mode === "approved" || r.updated_by !== me);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const allPicked = selectable.length > 0 && selectable.every((r) => picked.has(r.id));

  const toggle = (id: number) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  if (rows.length === 0) {
    return (
      <div className="space-y-3">
        <FormMessage state={state} />
        <p className="rounded-lg border border-dashed border-gray-300 bg-white p-6 text-gray-600">
          Nothing is waiting. Values appear here once someone submits them from Data entry.
        </p>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="companyId" value={companyId} />
      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <thead className="border-b border-gray-200 bg-gray-50 text-xs text-gray-600 uppercase">
            <tr>
              <th className="w-10 p-3">
                <input
                  type="checkbox"
                  aria-label="Select all"
                  checked={allPicked}
                  onChange={() => setPicked(allPicked ? new Set() : new Set(selectable.map((r) => r.id)))}
                  className="h-4 w-4 accent-emerald-700"
                />
              </th>
              <th className="p-3">Year</th>
              <th className="p-3">Metric</th>
              <th className="p-3 text-right">Value</th>
              <th className="p-3">Entered by</th>
              <th className="p-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((r) => {
              const own = mode === "pending" && r.updated_by === me;
              return (
                <tr key={r.id} className={own ? "bg-gray-50 text-gray-500" : undefined}>
                  <td className="p-3">
                    {own ? (
                      <span title="You entered this value, so someone else must approve it (four-eyes rule)">—</span>
                    ) : (
                      <input
                        type="checkbox"
                        name="id"
                        value={r.id}
                        checked={picked.has(r.id)}
                        onChange={() => toggle(r.id)}
                        aria-label={`Select ${r.label} ${r.fy}`}
                        className="h-4 w-4 accent-emerald-700"
                      />
                    )}
                  </td>
                  <td className="p-3 whitespace-nowrap">{r.fy}</td>
                  <td className="p-3">
                    {r.label}
                    {r.entry_method === "ai_extracted" && (
                      <span className="ml-1 text-xs text-gray-500">(read from a document)</span>
                    )}
                  </td>
                  <td className="p-3 text-right tabular-nums whitespace-nowrap">
                    {r.unit === "bool" ? (r.value === 1 ? "Yes" : "No") : formatNumber(r.value, r.value % 1 ? 2 : 0)}{" "}
                    <span className="text-xs text-gray-500">{r.unitLabel}</span>
                  </td>
                  <td className="p-3">
                    {r.updated_by}
                    {own && <span className="block text-xs">You entered this</span>}
                  </td>
                  <td className="p-3">
                    <StatusBadge status={r.status} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Field label={mode === "pending" ? "Comment (needed when rejecting)" : "Reason for unlocking"}>
        <textarea name="comment" rows={2} maxLength={500} className={inputClass} />
      </Field>
      <FormMessage state={state} />
      <div className="flex flex-wrap gap-3">
        {mode === "pending" && (
          <SubmitButton name="decision" value="approve" disabled={picked.size === 0}>
            Approve {picked.size || ""} selected
          </SubmitButton>
        )}
        <SubmitButton name="decision" value="reject" variant="danger" disabled={picked.size === 0}>
          {mode === "pending" ? "Reject" : "Reject and unlock"} {picked.size || ""} selected
        </SubmitButton>
      </div>
    </form>
  );
}
