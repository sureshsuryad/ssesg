"use client";

import {
  CartesianGrid,
  LabelList,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { formatNumber } from "@/lib/format";

// Categorical slots 1-3 of the validated chart palette (light mode). Scenarios are named in Settings,
// so each one gets its slot from the sorted list of names: it keeps its colour whatever order the API
// returns them in. A 4th or later scenario is drawn in grey; the legend and tables still name it.
const PALETTE = ["#257de0", "#f47230", "#00b894"];
const FALLBACK = "#666666";

export function scenarioColor(key: string, allKeys: string[]): string {
  return PALETTE[[...allKeys].sort().indexOf(key)] ?? FALLBACK;
}
const INK_SECONDARY = "#666666";
const GRID = "#e7e7e7";
const AXIS = "#c2c2c2";

export type CostSeries = { key: string; label: string; points: { year: number; crore: number }[] };

export function ScenarioCostChart({ series }: { series: CostSeries[] }) {
  const years = [...new Set(series.flatMap((s) => s.points.map((p) => p.year)))].sort();
  const data = years.map((year) => {
    const row: Record<string, number> = { year };
    for (const s of series) {
      const p = s.points.find((x) => x.year === year);
      if (p) row[s.key] = p.crore;
    }
    return row;
  });
  const last = years[years.length - 1];
  const keys = series.map((s) => s.key);

  return (
    <div
      className="h-72 w-full"
      role="img"
      aria-label={`Total climate cost in INR crore per year by scenario. ${series
        .map((s) => `${s.label}: ${s.points.map((p) => `${p.year} ${formatNumber(p.crore, 2)}`).join(", ")}`)
        .join("; ")}.`}
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 24, right: 56, bottom: 0, left: 8 }}>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis
            dataKey="year"
            tickLine={false}
            axisLine={{ stroke: AXIS }}
            tick={{ fill: INK_SECONDARY, fontSize: 12 }}
            padding={{ left: 16, right: 16 }}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={56}
            tick={{ fill: INK_SECONDARY, fontSize: 12 }}
            tickFormatter={(v: number) => formatNumber(v, 0)}
          />
          <Tooltip
            formatter={(v: unknown, name: unknown) => [
              typeof v === "number" ? `INR ${formatNumber(v, 2)} crore` : String(v),
              series.find((s) => s.key === name)?.label ?? String(name),
            ]}
            labelFormatter={(y: unknown) => `Year ${String(y)}`}
          />
          <Legend
            formatter={(key: unknown) => (
              <span style={{ color: "#333333" }}>{series.find((s) => s.key === key)?.label ?? String(key)}</span>
            )}
          />
          {series.map((s) => (
            <Line
              key={s.key}
              dataKey={s.key}
              stroke={scenarioColor(s.key, keys)}
              strokeWidth={2}
              dot={{ r: 4, strokeWidth: 2, stroke: "#ffffff", fill: scenarioColor(s.key, keys) }}
              activeDot={{ r: 6 }}
              isAnimationActive={false}
            >
              <LabelList
                dataKey={s.key}
                position="right"
                content={(props) => {
                  const { x, y, value, index } = props as {
                    x?: number;
                    y?: number;
                    value?: number;
                    index?: number;
                  };
                  if (index !== data.length - 1 || x == null || y == null || typeof value !== "number") return null;
                  return (
                    <text x={x + 8} y={y + 4} fontSize={11} fill="#333333">
                      {formatNumber(value, 1)}
                    </text>
                  );
                }}
              />
            </Line>
          ))}
        </LineChart>
      </ResponsiveContainer>
      <span className="sr-only">Last year shown: {last}</span>
    </div>
  );
}
