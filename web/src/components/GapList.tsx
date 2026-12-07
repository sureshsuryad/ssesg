import type { Gap } from "@/lib/schemas";
import { PILLAR_NAMES, formatNumber } from "@/lib/format";

export function GapList({ gaps }: { gaps: Gap[] }) {
  if (gaps.length === 0) {
    return <p className="text-sm text-gray-600">No significant gaps found.</p>;
  }
  return (
    <ol className="divide-y divide-gray-100">
      {gaps.map((gap, i) => (
        <li key={gap.kpi} className="flex gap-3 py-3 first:pt-0 last:pb-0">
          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gray-100 text-xs font-semibold text-gray-700">
            {i + 1}
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="font-medium text-gray-900">{gap.label}</span>
              <span className="text-sm font-semibold text-emerald-700">
                +{formatNumber(gap.potential_points)} points
              </span>
            </p>
            <p className="mt-0.5 text-xs text-gray-500">
              {PILLAR_NAMES[gap.pillar]}
              {gap.missing_data && " · data missing"}
            </p>
            <p className="mt-1 text-sm text-gray-700">{gap.action}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
