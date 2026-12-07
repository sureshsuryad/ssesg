import { NOT_REPORTED, formatNumber } from "@/lib/format";

export type MeterRow = {
  name: string;
  value: number | null;
  /** The figure shown at the end of the row, e.g. "62.4" or "89.7%". */
  display?: string;
};

/** A name, a bar and a figure per row, each out of 100. */
export function MeterList({ rows, label }: { rows: MeterRow[]; label: string }) {
  return (
    <ul className="space-y-3" aria-label={label}>
      {rows.map((row) => {
        const pct = row.value == null ? 0 : Math.max(0, Math.min(100, row.value));
        const figure =
          row.value == null ? NOT_REPORTED : (row.display ?? formatNumber(row.value));
        return (
          <li
            key={row.name}
            className="grid grid-cols-[minmax(6rem,9rem)_1fr_auto] items-center gap-3"
          >
            <span className="text-sm text-gray-700">{row.name}</span>
            <span
              className="h-2 rounded-full bg-gray-100"
              role="meter"
              aria-label={row.name}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={row.value ?? undefined}
              aria-valuetext={figure}
            >
              <span
                className="block h-2 rounded-full bg-emerald-600"
                style={{ width: `${pct}%` }}
              />
            </span>
            <span className="w-24 text-right text-sm font-medium tabular-nums text-gray-900">
              {figure}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
