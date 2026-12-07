"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { formatNumber } from "@/lib/format";

export type TrendPoint = {
  fy: string;
  scope1: number;
  scope2: number;
  total: number;
};

// Categorical slots 1 and 2 of the validated chart palette (light mode).
const SCOPE1 = "#257de0";
const SCOPE2 = "#f47230";
const INK_SECONDARY = "#666666";
const GRID = "#e7e7e7";
const AXIS = "#c2c2c2";

const fmt = (v: unknown) => (typeof v === "number" ? formatNumber(v) : String(v ?? ""));

export function EmissionsTrendChart({ data }: { data: TrendPoint[] }) {
  return (
    <div>
      <div
        className="h-64 w-full"
        role="img"
        aria-label={`Scope 1 and market-based Scope 2 emissions by financial year, in tCO2e. ${data
          .map((d) => `${d.fy}: ${formatNumber(d.total)} total`)
          .join("; ")}.`}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 24, right: 8, bottom: 0, left: 8 }}>
            <CartesianGrid vertical={false} stroke={GRID} />
            <XAxis
              dataKey="fy"
              tickLine={false}
              axisLine={{ stroke: AXIS }}
              tick={{ fill: INK_SECONDARY, fontSize: 12 }}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={56}
              tick={{ fill: INK_SECONDARY, fontSize: 12 }}
              tickFormatter={(v: number) => formatNumber(v, 0)}
            />
            <Tooltip
              cursor={{ fill: "rgba(11,11,11,0.04)" }}
              formatter={(value, name) => [`${fmt(value)} tCO2e`, name]}
              contentStyle={{ borderRadius: 8, borderColor: GRID, fontSize: 13 }}
            />
            <Legend
              verticalAlign="top"
              align="left"
              iconType="square"
              wrapperStyle={{ fontSize: 12, paddingBottom: 8 }}
              formatter={(value) => <span style={{ color: INK_SECONDARY }}>{value}</span>}
            />
            <Bar
              dataKey="scope1"
              name="Scope 1"
              stackId="e"
              fill={SCOPE1}
              stroke="#ffffff"
              strokeWidth={2}
              maxBarSize={56}
              isAnimationActive={false}
            />
            <Bar
              dataKey="scope2"
              name="Scope 2 (market-based)"
              stackId="e"
              fill={SCOPE2}
              stroke="#ffffff"
              strokeWidth={2}
              radius={[4, 4, 0, 0]}
              maxBarSize={56}
              isAnimationActive={false}
            >
              <LabelList
                dataKey="total"
                position="top"
                formatter={fmt}
                style={{ fill: "#191919", fontSize: 12, fontWeight: 600 }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-gray-600 hover:text-gray-900">
          Show as table
        </summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-left tabular-nums">
            <thead className="text-gray-600">
              <tr>
                <th className="py-1 pr-4 font-medium">Year</th>
                <th className="py-1 pr-4 text-right font-medium">Scope 1</th>
                <th className="py-1 pr-4 text-right font-medium">Scope 2 (market)</th>
                <th className="py-1 text-right font-medium">Total (tCO2e)</th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.fy} className="border-t border-gray-100">
                  <td className="py-1 pr-4">{d.fy}</td>
                  <td className="py-1 pr-4 text-right">{formatNumber(d.scope1)}</td>
                  <td className="py-1 pr-4 text-right">{formatNumber(d.scope2)}</td>
                  <td className="py-1 text-right font-medium">{formatNumber(d.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
