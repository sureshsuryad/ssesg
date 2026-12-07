import type { Delta } from "@/lib/format";

/** One headline number. For emissions, lower is better, so "down" is shown as good. */
export function StatTile({
  label,
  value,
  unit,
  delta,
  deltaLabel,
  testId,
}: {
  label: string;
  value: string;
  unit?: string;
  delta?: Delta | null;
  deltaLabel?: string;
  testId?: string;
}) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4">
      <p className="text-sm text-gray-600">{label}</p>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-1.5">
        <span className="text-2xl font-semibold text-gray-900" data-testid={testId}>
          {value}
        </span>
        {unit && <span className="text-sm text-gray-500">{unit}</span>}
      </p>
      {delta && (
        <p
          className={`mt-2 text-xs font-medium ${
            delta.direction === "down"
              ? "text-[#006c10]"
              : delta.direction === "up"
                ? "text-[#b42318]"
                : "text-gray-600"
          }`}
        >
          <span aria-hidden="true">
            {delta.direction === "down" ? "▼ " : delta.direction === "up" ? "▲ " : ""}
          </span>
          {delta.text}
          {deltaLabel && <span className="font-normal text-gray-500"> {deltaLabel}</span>}
        </p>
      )}
    </div>
  );
}
