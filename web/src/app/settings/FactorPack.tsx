"use client";

import { useActionState } from "react";

import { FormMessage, SubmitButton } from "@/components/ui";
import type { FactorLibrary } from "@/lib/schemas";

import { applyFactorPack } from "./actions";

/** One step: load a published factor pack (India: CEA + IPCC) into Settings, each value with its source. */
export function FactorPack({ packKey, pack, canEdit }: { packKey: string; pack: FactorLibrary["packs"][string]; canEdit: boolean }) {
  const [state, action] = useActionState(applyFactorPack, null);
  const missing = pack.factors.filter((f) => !f.in_settings).length;
  return (
    <form action={action} className="space-y-3" aria-label={`Load ${pack.label}`}>
      <input type="hidden" name="pack" value={packKey} />
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead className="text-left text-xs text-gray-600">
            <tr>
              <th className="py-1 pr-3">Metric</th>
              <th className="pr-3">Official value</th>
              <th className="pr-3">Source</th>
              <th>In Settings now</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 align-top">
            {pack.factors.map((f) => (
              <tr key={f.metric_code}>
                <td className="py-2 pr-3 font-medium text-gray-900">{f.label}</td>
                <td className="pr-3 whitespace-nowrap tabular-nums">
                  {f.value} {f.unit}
                </td>
                <td className="pr-3 text-xs text-gray-700">
                  {f.source}
                  <span className="mt-0.5 block text-gray-500">{f.how}</span>
                </td>
                <td className="text-xs whitespace-nowrap">
                  {f.in_settings ? (
                    <span className="text-emerald-800">✓ {f.in_settings.value}</span>
                  ) : (
                    <span className="text-amber-800">Missing</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pack.not_included.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-xs text-gray-600">
          {pack.not_included.map((n) => (
            <li key={n.metric_code}>
              <strong>{n.label}</strong> is not in the pack: {n.why}
            </li>
          ))}
        </ul>
      )}
      {canEdit ? (
        <div className="flex flex-wrap items-center gap-4">
          <SubmitButton busy="Loading…">
            {missing > 0 ? `Load ${missing} missing factor${missing === 1 ? "" : "s"}` : "Load again"}
          </SubmitButton>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" name="overwrite" /> Also replace values I entered myself
          </label>
        </div>
      ) : (
        <p className="text-xs text-gray-500">Only the platform admin can load these into Settings.</p>
      )}
      <FormMessage state={state} />
    </form>
  );
}
