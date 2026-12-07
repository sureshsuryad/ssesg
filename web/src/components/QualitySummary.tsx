import { formatPct } from "@/lib/format";
import { MeterList } from "./MeterList";

export function QualitySummary({
  completenessPct,
  errors,
  warnings,
  readyToReport,
}: {
  completenessPct: number;
  errors: number;
  warnings: number;
  readyToReport: boolean;
}) {
  return (
    <div className="space-y-4">
      <MeterList
        label="Data completeness"
        rows={[
          {
            name: "Required data",
            value: completenessPct,
            display: formatPct(completenessPct),
          },
        ]}
      />
      <ul className="flex flex-wrap gap-2 text-sm">
        <li
          className={`rounded-full px-3 py-1 ${
            readyToReport ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"
          }`}
        >
          <span aria-hidden="true">{readyToReport ? "✓ " : "✕ "}</span>
          {readyToReport ? "Ready to report" : "Not ready to report"}
        </li>
        <li className="rounded-full bg-gray-100 px-3 py-1 text-gray-800">
          <span aria-hidden="true">✕ </span>
          {errors} {errors === 1 ? "error" : "errors"}
        </li>
        <li className="rounded-full bg-gray-100 px-3 py-1 text-gray-800">
          <span aria-hidden="true">! </span>
          {warnings} {warnings === 1 ? "warning" : "warnings"}
        </li>
      </ul>
    </div>
  );
}
