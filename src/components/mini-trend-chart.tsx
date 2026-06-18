"use client";

import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { MarketAsset } from "@/lib/types";

export function MiniTrendChart({ asset }: { asset: MarketAsset }) {
  const data = [
    { label: "7d", value: Number(asset.percentChange7d.toFixed(2)) },
    { label: "24h", value: Number(asset.percentChange24h.toFixed(2)) },
    { label: "1h", value: Number(asset.percentChange1h.toFixed(2)) },
    { label: "trap", value: Number((asset.trapScore / 3).toFixed(2)) }
  ];

  return (
    <div className="chart-shell" aria-label={`${asset.symbol} derived momentum curve`}>
      <ResponsiveContainer width="100%" height={260}>
        <AreaChart data={data} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
          <XAxis dataKey="label" stroke="var(--color-muted)" tickLine={false} axisLine={false} />
          <YAxis stroke="var(--color-muted)" tickLine={false} axisLine={false} width={36} />
          <Tooltip
            contentStyle={{
              background: "var(--color-paper-2)",
              border: "1px solid var(--color-rule)",
              borderRadius: "var(--radius-md)",
              color: "var(--color-ink)"
            }}
          />
          <Area
            type="monotone"
            dataKey="value"
            stroke="var(--color-accent)"
            fill="var(--color-bloom-a)"
            strokeWidth={2}
            dot={{ r: 4, fill: "var(--color-accent)" }}
            activeDot={{ r: 5 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
