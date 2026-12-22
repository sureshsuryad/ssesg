"use client";

import { useActionState, useState } from "react";

import { StatusBadge } from "@/components/StatusBadge";
import { Field, FormMessage, SubmitButton, inputClass } from "@/components/ui";
import { formatFactor, formatNumber } from "@/lib/format";
import type { Scope3Entry, Scope3Summary } from "@/lib/schemas";

import { decideEntries } from "./actions";

type Line = Scope3Summary["lines"][number];

const METHOD_LABEL = { supplier: "Supplier-specific", activity: "Activity-based", spend: "Spend-based estimate" };

export function EntryTable({
  companyId,
  entries,
  lines,
  categoryLabels,
  me,
  canEnter,
  canApprove,
}: {
  companyId: number;
  entries: Scope3Entry[];
  lines: Line[];
  categoryLabels: Record<number, string>;
  me: string | null;
  canEnter: boolean;
  canApprove: boolean;
}) {
  const [state, action] = useActionState(decideEntries, null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const byId = new Map(lines.map((l) => [l.id, l]));
  const canAct = canEnter || canApprove;
  const toggle = (id: number) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  if (entries.length === 0) {
    return (
      <div className="space-y-3">
        <FormMessage state={state} />
        <p className="rounded-lg border border-dashed border-gray-300 bg-white p-6 text-gray-600">
          No Scope 3 lines for this year yet.
        </p>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="companyId" value={companyId} />
      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="w-full min-w-[48rem] text-left text-sm" data-testid="scope3-lines">
          <thead className="border-b border-gray-200 bg-gray-50 text-xs text-gray-600 uppercase">
            <tr>
              {canAct && <th className="w-10 p-3" />}
              <th className="p-3">Category</th>
              <th className="p-3">Line</th>
              <th className="p-3 text-right">Quantity</th>
              <th className="p-3">Factor</th>
              <th className="p-3 text-right">tCO2e</th>
              <th className="p-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {entries.map((e) => {
              const line = byId.get(e.id);
              const own = e.updated_by === me;
              return (
                <tr key={e.id} data-testid={`scope3-line-${e.id}`}>
                  {canAct && (
                    <td className="p-3">
                      <input
                        type="checkbox"
                        name="id"
                        value={e.id}
                        checked={picked.has(e.id)}
                        onChange={() => toggle(e.id)}
                        aria-label={`Select ${e.description}`}
                        className="h-4 w-4 accent-emerald-700"
                      />
                    </td>
                  )}
                  <td className="p-3">
                    {e.category}. {categoryLabels[e.category]}
                  </td>
                  <td className="p-3">
                    {e.description}
                    <span className="block text-xs text-gray-500">
                      {METHOD_LABEL[e.method]} · {e.updated_by}
                      {own && " (you)"}
                    </span>
                    {e.note && <span className="block text-xs text-gray-500">{e.note}</span>}
                  </td>
                  <td className="p-3 text-right tabular-nums whitespace-nowrap">
                    {formatNumber(e.quantity, e.quantity % 1 ? 2 : 0)} <span className="text-xs text-gray-500">{e.unit}</span>
                  </td>
                  <td className="p-3 text-xs text-gray-600">
                    {e.method === "supplier"
                      ? "Supplier's own figure"
                      : line?.factor != null
                        ? `${formatFactor(line.factor)} ${line.factor_unit} · ${line.source}, ${line.factor_year}`
                        : <span className="font-medium text-amber-800">Factor “{e.factor_key}” missing in Settings</span>}
                  </td>
                  <td className="p-3 text-right tabular-nums">
                    {line?.tco2e != null ? formatNumber(line.tco2e, 2) : <span className="text-amber-800">Not calculated</span>}
                  </td>
                  <td className="p-3">
                    <StatusBadge status={e.status} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {canAct && (
        <>
          {canApprove && (
            <Field label="Comment (needed when rejecting)">
              <textarea name="comment" rows={2} maxLength={1000} className={inputClass} />
            </Field>
          )}
          <p className="text-xs text-gray-500">
            Draft and rejected lines can be sent for approval or deleted. Someone other than the person who entered a
            line must approve it (four-eyes rule). Approved lines are locked.
          </p>
          <FormMessage state={state} />
          <div className="flex flex-wrap gap-3">
            {canEnter && (
              <SubmitButton name="decision" value="submit" disabled={picked.size === 0}>
                Send {picked.size || ""} for approval
              </SubmitButton>
            )}
            {canApprove && (
              <>
                <SubmitButton name="decision" value="approve" disabled={picked.size === 0}>
                  Approve {picked.size || ""}
                </SubmitButton>
                <SubmitButton name="decision" value="reject" variant="danger" disabled={picked.size === 0}>
                  Reject {picked.size || ""}
                </SubmitButton>
              </>
            )}
            {canEnter && (
              <SubmitButton name="decision" value="delete" variant="secondary" disabled={picked.size === 0}>
                Delete {picked.size || ""}
              </SubmitButton>
            )}
          </div>
        </>
      )}
    </form>
  );
}
