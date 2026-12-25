"use client";

import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { TrendingUp } from "lucide-react";
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";
import { cn } from "@/lib/utils";
import type { YearSnapshot } from "@/lib/finance/dividend-snowball";

interface DividendSnowballChartsProps {
  schedule: YearSnapshot[];
  years: number;
  targetMonthlyIncome: number;
}

export function DividendSnowballCharts({
  schedule,
  years,
  targetMonthlyIncome,
}: DividendSnowballChartsProps) {
  const [activeTab, setActiveTab] = React.useState<"capital" | "income">("capital");
  const [showSchedule, setShowSchedule] = React.useState(false);

  return (
    <>
      {/* Interactive Growth Visualizer */}
      <div className="bg-background/40 p-4 rounded-xl border border-border/50 space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-400" />
            <span className="text-xs font-black uppercase tracking-wider text-foreground">
              Compounding Trajectory ({years} Years)
            </span>
          </div>

          <div className="flex items-center gap-1 bg-muted/40 p-0.5 rounded-lg border border-border/40 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab("capital")}
              className={cn(
                "px-3 py-1 rounded font-bold transition-all text-xs",
                activeTab === "capital"
                  ? "bg-primary text-primary-foreground shadow"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Capital Growth ($)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("income")}
              className={cn(
                "px-3 py-1 rounded font-bold transition-all text-xs",
                activeTab === "income"
                  ? "bg-primary text-primary-foreground shadow"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Monthly Income ($)
            </button>
          </div>
        </div>

        <div className="h-[260px] w-full pt-2">
          <ResponsiveContainer width="100%" height="100%">
            {activeTab === "capital" ? (
              <AreaChart data={schedule} margin={{ top: 10, right: 10, bottom: 0, left: 10 }}>
                <defs>
                  <linearGradient id="valGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10b981" stopOpacity={0.4} />
                    <stop offset="100%" stopColor="#10b981" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="contribGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#6366f1" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="#6366f1" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                <XAxis dataKey="year" stroke="#71717a" fontSize={11} tickFormatter={(v) => `Yr ${v}`} />
                <YAxis
                  stroke="#71717a"
                  fontSize={11}
                  tickFormatter={(v) => {
                    if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`;
                    if (v >= 1_000) return `$${(v / 1_000).toFixed(0)}k`;
                    return `$${v}`;
                  }}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const item = payload[0].payload as YearSnapshot;
                    return (
                      <div className="bg-popover/95 border border-border/60 p-3 rounded-lg shadow-xl text-xs space-y-1">
                        <p className="font-bold text-foreground">Year {item.year}</p>
                        <p className="text-emerald-400 font-mono font-bold">
                          Total Value: ${item.portfolioValue.toLocaleString()}
                        </p>
                        <p className="text-indigo-400 font-mono">
                          Out of Pocket: ${item.totalContributed.toLocaleString()}
                        </p>
                        <p className="text-muted-foreground font-mono">
                          Reinvested/Gains: ${item.reinvestedGains.toLocaleString()}
                        </p>
                      </div>
                    );
                  }}
                />
                <Area type="monotone" dataKey="portfolioValue" stroke="#10b981" strokeWidth={2} fill="url(#valGrad)" />
                <Area type="monotone" dataKey="totalContributed" stroke="#6366f1" strokeWidth={1.5} fill="url(#contribGrad)" />
              </AreaChart>
            ) : (
              <BarChart data={schedule} margin={{ top: 10, right: 10, bottom: 0, left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                <XAxis dataKey="year" stroke="#71717a" fontSize={11} tickFormatter={(v) => `Yr ${v}`} />
                <YAxis
                  stroke="#71717a"
                  fontSize={11}
                  tickFormatter={(v) => {
                    if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`;
                    if (v >= 1_000) return `$${(v / 1_000).toFixed(0)}k`;
                    return `$${v}`;
                  }}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const item = payload[0].payload as YearSnapshot;
                    return (
                      <div className="bg-popover/95 border border-border/60 p-3 rounded-lg shadow-xl text-xs space-y-1">
                        <p className="font-bold text-foreground">Year {item.year}</p>
                        <p className="text-emerald-400 font-mono font-bold">
                          Monthly Income: ${item.monthlyDividends.toLocaleString()}/mo
                        </p>
                        <p className="text-muted-foreground font-mono">
                          Annual Payout: ${item.annualDividends.toLocaleString()}/yr
                        </p>
                        <p className="text-primary font-mono">Yield on Cost: {item.yieldOnCostPct}%</p>
                      </div>
                    );
                  }}
                />
                <ReferenceLine
                  y={targetMonthlyIncome}
                  stroke="#f59e0b"
                  strokeDasharray="4 4"
                  label={{
                    value: `Target Goal: $${targetMonthlyIncome.toLocaleString()}/mo`,
                    fill: "#f59e0b",
                    fontSize: 10,
                    position: "top",
                  }}
                />
                <Bar dataKey="monthlyDividends" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      </div>

      {/* Collapsible Year-by-Year Schedule */}
      <div className="border border-border/50 rounded-xl overflow-hidden bg-background/30">
        <button
          type="button"
          onClick={() => setShowSchedule((prev) => !prev)}
          className="w-full flex items-center justify-between p-3.5 text-xs font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors bg-muted/20"
        >
          <span>Full Year-by-Year Amortization Schedule</span>
          <span className="text-[10px] font-mono text-primary">
            {showSchedule ? "Hide Table ▲" : "View Full Schedule ▼"}
          </span>
        </button>

        {showSchedule && (
          <div className="overflow-x-auto max-h-60 custom-scrollbar divide-y divide-border/20 text-xs">
            <table className="w-full text-left font-mono">
              <thead className="bg-muted/40 text-[10px] uppercase font-bold text-muted-foreground sticky top-0">
                <tr>
                  <th className="py-2 px-3">Year</th>
                  <th className="py-2 px-3">Portfolio Value</th>
                  <th className="py-2 px-3">Monthly Div</th>
                  <th className="py-2 px-3">Annual Div</th>
                  <th className="py-2 px-3">Yield on Cost</th>
                  <th className="py-2 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/20">
                {schedule.map((row) => (
                  <tr
                    key={row.year}
                    className={cn(
                      "hover:bg-muted/20 transition-colors",
                      row.isCrossover && "bg-amber-500/5"
                    )}
                  >
                    <td className="py-1.5 px-3 font-bold">Yr {row.year}</td>
                    <td className="py-1.5 px-3">${row.portfolioValue.toLocaleString()}</td>
                    <td className="py-1.5 px-3 text-emerald-400 font-bold">
                      ${row.monthlyDividends.toLocaleString()}
                    </td>
                    <td className="py-1.5 px-3">${row.annualDividends.toLocaleString()}</td>
                    <td className="py-1.5 px-3 text-primary">{row.yieldOnCostPct}%</td>
                    <td className="py-1.5 px-3 text-[10px]">
                      {row.isCrossover ? (
                        <Badge
                          variant="outline"
                          className="text-[9px] px-1.5 py-0 bg-amber-500/10 text-amber-400 border-amber-500/30"
                        >
                          Crossover 🔥
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground/50">Accumulating</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
