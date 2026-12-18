"use client";

import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export interface BarDatum {
  name: string;
  value: number;
}

interface HorizontalBarChartProps {
  data: BarDatum[];
  /** Accessible description of what the chart shows. */
  label: string;
  color?: string;
  /** Per-category colour override. */
  colors?: Record<string, string>;
}

/** Horizontal bar chart of real counts. Callers must not render it with empty data. */
export function HorizontalBarChart({ data, label, color = "#0f2744", colors }: HorizontalBarChartProps) {
  const height = Math.max(180, data.length * 34 + 24);
  return (
    <div role="img" aria-label={label} style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 24, bottom: 4, left: 8 }}>
          <CartesianGrid horizontal={false} stroke="#e2e8f0" />
          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: "#475569" }} />
          <YAxis
            type="category"
            dataKey="name"
            width={118}
            interval={0}
            tick={{ fontSize: 12, fill: "#0f172a" }}
          />
          <Tooltip
            cursor={{ fill: "#f1f5f9" }}
            formatter={(value) => [String(value), "Leads"]}
            contentStyle={{ borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 12 }}
          />
          <Bar dataKey="value" radius={[0, 4, 4, 0]} maxBarSize={22} label={{ position: "right", fontSize: 12, fill: "#0f172a" }}>
            {data.map((d) => (
              <Cell key={d.name} fill={colors?.[d.name] ?? color} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
