import { Card } from "./Card";
import { formatNumber } from "@/lib/format";

export function ScoreCard({
  overall,
  band,
  kpiCoveragePct,
  message,
}: {
  overall: number | null;
  band: string | null;
  kpiCoveragePct: number;
  /** Why there is no score, when the sector has no weights and benchmarks in Settings yet. */
  message?: string | null;
}) {
  return (
    <Card title="ESG score">
      {message ? (
        <p className="text-gray-700" data-testid="score-message">
          {message}
        </p>
      ) : overall == null ? (
        <p className="text-gray-600">Not enough data to score yet.</p>
      ) : (
        <>
          <p className="flex items-baseline gap-2">
            <span
              className="text-6xl font-semibold leading-none text-gray-900"
              data-testid="esg-score"
            >
              {formatNumber(overall)}
            </span>
            <span className="text-sm text-gray-500">/ 100</span>
          </p>
          {band && (
            <p className="mt-3 inline-block rounded-full bg-emerald-50 px-3 py-1 text-sm font-medium text-emerald-800">
              {band}
            </p>
          )}
        </>
      )}
      <p className="mt-4 text-xs text-gray-500">
        Based on {formatNumber(kpiCoveragePct)}% of scoring KPIs. Higher is
        better.
      </p>
    </Card>
  );
}
