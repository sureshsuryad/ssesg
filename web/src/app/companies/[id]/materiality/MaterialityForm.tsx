"use client";

import { useActionState } from "react";

import { FormMessage, SubmitButton, useSubmitKeepingValues } from "@/components/ui";
import type { Materiality } from "@/lib/schemas";

import { saveMateriality } from "./actions";

const SCORES = ["", "1", "2", "3", "4", "5"];

export function MaterialityForm({ companyId, data, canEdit }: { companyId: number; data: Materiality; canEdit: boolean }) {
  const [state, action] = useActionState(saveMateriality, null);
  const save = useSubmitKeepingValues(action);
  return (
    <form onSubmit={save.onSubmit} className="space-y-4" aria-label="Materiality assessment">
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="fy" value={data.fy} />
      <label className="block text-sm font-medium text-gray-800">
        Threshold agreed by the board (1-5)
        <select
          name="threshold"
          defaultValue={data.threshold ?? ""}
          disabled={!canEdit}
          className="ml-2 rounded border border-gray-300 px-2 py-1"
        >
          {SCORES.map((s) => (
            <option key={s} value={s}>
              {s || "Not set"}
            </option>
          ))}
        </select>
      </label>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead className="text-left text-xs text-gray-600">
            <tr>
              <th className="py-2 pr-2">Topic</th>
              <th className="px-2">Impact on people & planet</th>
              <th className="px-2">Effect on finances</th>
              <th className="px-2">Why (optional)</th>
              <th className="px-2">Result</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {data.topics.map((t) => (
              <tr key={t.key}>
                <td className="py-2 pr-2">
                  <input type="hidden" name="topic" value={t.key} />
                  <span className="font-medium text-gray-900">{t.label}</span>
                  <span className="block text-xs text-gray-500">
                    {t.gri} · SDG {t.sdg.join(", ")}
                  </span>
                </td>
                {(["impact", "financial"] as const).map((dim) => (
                  <td key={dim} className="px-2">
                    <select
                      name={`${dim}:${t.key}`}
                      aria-label={`${dim === "impact" ? "Impact" : "Financial"} score for ${t.label}`}
                      defaultValue={t[dim] ?? ""}
                      disabled={!canEdit}
                      className="rounded border border-gray-300 px-1 py-1"
                    >
                      {SCORES.map((s) => (
                        <option key={s} value={s}>
                          {s || "–"}
                        </option>
                      ))}
                    </select>
                  </td>
                ))}
                <td className="px-2">
                  <input
                    name={`rationale:${t.key}`}
                    defaultValue={t.rationale ?? ""}
                    disabled={!canEdit}
                    maxLength={2000}
                    aria-label={`Why, for ${t.label}`}
                    className="w-48 rounded border border-gray-300 px-2 py-1"
                  />
                </td>
                <td className="px-2 text-xs" data-testid={`material-${t.key}`}>
                  {t.material === true && (
                    <span className="rounded-full bg-emerald-700 px-2 py-0.5 font-medium text-white">
                      Material ({t.basis.join(" + ")})
                    </span>
                  )}
                  {t.material === false && <span className="text-gray-500">Not material</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <FormMessage state={state} />
      {canEdit && <SubmitButton busy="Saving…">Save assessment</SubmitButton>}
    </form>
  );
}
