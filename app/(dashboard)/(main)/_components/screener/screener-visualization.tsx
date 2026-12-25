"use client";

import * as React from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Cell,
  ReferenceLine,
} from "recharts";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  BarChart3,
  TrendingUp,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Layers,
  Percent,
  Flame,
  ShieldCheck,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import type { ScreenerMode } from "./screener-configs";
import type {
  EtfScreenerAggregates,
  StockScreenerAggregates,
} from "@/controllers/stock-data-controller";

interface ScreenerVisualizationProps {
  mode: ScreenerMode;
  data: any[];
  aggregates?: EtfScreenerAggregates | StockScreenerAggregates;
  onSelectSymbol: (symbol: string) => void;
  selectedSymbol: string | null;
  totalResults?: number;
}

type ChartTab = "primary" | "momentum";

const EtfEfficiencyTooltip = ({ active, payload }: any) => {
  if (!active || !payload?.length) return null;
  const item = payload[0].payload;
  const yieldVal = Number(item.annual_dividend_yield_pct) || 0;
  const expenseVal = Number(item.expense_ratio_pct) || 0;
  const spread = yieldVal - expenseVal;

  return (
    <div className="bg-popover/95 backdrop-blur-md border border-border/80 p-3 rounded-lg shadow-2xl text-xs min-w-[200px] z-50">
      <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-1.5 mb-2">
        <div className="font-black text-primary text-sm flex items-center gap-1.5">
          <div className="w-2 h-2 rounded-full bg-primary" />
          {item.symbol}
        </div>
        <Badge variant="outline" className="text-[9px] uppercase font-bold py-0 h-4">
          {item.asset_class || "ETF"}
        </Badge>
      </div>
      <div className="text-[11px] text-muted-foreground truncate mb-2 max-w-[220px]" title={item.etf_name}>
        {item.etf_name}
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 font-mono text-[11px]">
        <span className="text-muted-foreground">Div Yield:</span>
        <span className="text-right font-bold text-emerald-500">{yieldVal.toFixed(2)}%</span>
        <span className="text-muted-foreground">Expense Ratio:</span>
        <span className="text-right font-bold text-indigo-400">{expenseVal.toFixed(2)}%</span>
        <span className="text-muted-foreground">Net Spread:</span>
        <span className={cn("text-right font-bold", spread > 0 ? "text-emerald-400" : "text-rose-400")}>
          {spread > 0 ? "+" : ""}{spread.toFixed(2)}%
        </span>
        <span className="text-muted-foreground">RSI (14D):</span>
        <span className={cn(
          "text-right font-bold",
          item.rsi != null && item.rsi < 35 ? "text-emerald-500" : item.rsi != null && item.rsi > 65 ? "text-rose-500" : "text-foreground"
        )}>
          {item.rsi != null ? Number(item.rsi).toFixed(1) : "N/A"}
        </span>
      </div>
    </div>
  );
};

const EtfMomentumTooltip = ({ active, payload }: any) => {
  if (!active || !payload?.length) return null;
  const item = payload[0].payload;
  const ytd = Number(item.ytd_price_change) || 0;
  const oneMonth = item.one_month_perf != null ? Number(item.one_month_perf) : null;

  return (
    <div className="bg-popover/95 backdrop-blur-md border border-border/80 p-3 rounded-lg shadow-2xl text-xs min-w-[200px] z-50">
      <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-1.5 mb-2">
        <div className="font-black text-primary text-sm flex items-center gap-1.5">
          <div className="w-2 h-2 rounded-full bg-primary" />
          {item.symbol}
        </div>
        <Badge variant="outline" className="text-[9px] uppercase font-bold py-0 h-4">
          {item.asset_class || "ETF"}
        </Badge>
      </div>
      <div className="text-[11px] text-muted-foreground truncate mb-2 max-w-[220px]" title={item.etf_name}>
        {item.etf_name}
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 font-mono text-[11px]">
        <span className="text-muted-foreground">YTD Return:</span>
        <span className={cn("text-right font-bold", ytd >= 0 ? "text-emerald-500" : "text-rose-500")}>
          {ytd >= 0 ? "+" : ""}{ytd.toFixed(2)}%
        </span>
        <span className="text-muted-foreground">1-Month Perf:</span>
        <span className={cn("text-right font-bold", oneMonth != null && oneMonth >= 0 ? "text-emerald-500" : "text-rose-500")}>
          {oneMonth != null ? `${oneMonth >= 0 ? "+" : ""}${oneMonth.toFixed(2)}%` : "N/A"}
        </span>
        <span className="text-muted-foreground">RSI Status:</span>
        <span className={cn(
          "text-right font-bold",
          item.rsi != null && item.rsi < 35 ? "text-emerald-500" : item.rsi != null && item.rsi > 65 ? "text-rose-500" : "text-foreground"
        )}>
          {item.rsi != null
            ? item.rsi < 35
              ? `${Number(item.rsi).toFixed(1)} (Oversold)`
              : item.rsi > 65
                ? `${Number(item.rsi).toFixed(1)} (Overbought)`
                : `${Number(item.rsi).toFixed(1)} (Neutral)`
            : "N/A"}
        </span>
      </div>
    </div>
  );
};

const StockTooltip = ({ active, payload }: any) => {
  if (!active || !payload?.length) return null;
  const item = payload[0].payload;
  const ticker = item.ticker || item.symbol;
  const quality = Number(item.quality_score) || 0;
  const pe = item.pe_ratio != null ? Number(item.pe_ratio) : null;
  const rsi = item.rsi != null ? Number(item.rsi) : null;
  const isDoubleGreen = quality > 80 && rsi != null && rsi < 35;

  return (
    <div className="bg-popover/95 backdrop-blur-md border border-border/80 p-3 rounded-lg shadow-2xl text-xs min-w-[210px] z-50">
      <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-1.5 mb-2">
        <div className="font-black text-primary text-sm flex items-center gap-1.5">
          <div className="w-2 h-2 rounded-full bg-primary" />
          {ticker}
        </div>
        <div className="flex items-center gap-1">
          {isDoubleGreen && (
            <Badge className="bg-emerald-500 text-black text-[8px] font-black uppercase py-0 h-4">
              Double Green
            </Badge>
          )}
          <Badge variant="outline" className="text-[9px] uppercase font-bold py-0 h-4">
            {item.sector || "Stock"}
          </Badge>
        </div>
      </div>
      <div className="text-[11px] text-muted-foreground truncate mb-2 max-w-[220px]" title={item.name}>
        {item.name}
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 font-mono text-[11px]">
        <span className="text-muted-foreground">Quality Score:</span>
        <span className="text-right font-bold text-emerald-500">{quality.toFixed(0)} / 100</span>
        <span className="text-muted-foreground">P/E Ratio:</span>
        <span className="text-right font-bold text-indigo-400">
          {pe != null ? `${pe.toFixed(1)}x` : "N/A"}
        </span>
        <span className="text-muted-foreground">RSI (14D):</span>
        <span className={cn(
          "text-right font-bold",
          rsi != null && rsi < 35 ? "text-emerald-500" : rsi != null && rsi > 65 ? "text-rose-500" : "text-foreground"
        )}>
          {rsi != null ? rsi.toFixed(1) : "N/A"}
        </span>
        <span className="text-muted-foreground">Price:</span>
        <span className="text-right font-bold text-foreground">
          {item.current_price || item.prev_close
            ? `$${Number(item.current_price || item.prev_close).toFixed(2)}`
            : "N/A"}
        </span>
      </div>
    </div>
  );
};

export function ScreenerVisualization({
  mode,
  data,
  aggregates,
  onSelectSymbol,
  selectedSymbol,
  totalResults,
}: ScreenerVisualizationProps) {
  const [chartTab, setChartTab] = React.useState<ChartTab>("primary");
  const [isCollapsed, setIsCollapsed] = React.useState(false);

  const isEtf = mode === "etf";
  const etfAgg = isEtf ? (aggregates as EtfScreenerAggregates | undefined) : undefined;
  const stockAgg = !isEtf ? (aggregates as StockScreenerAggregates | undefined) : undefined;

  const chartData = React.useMemo(() => {
    if (isEtf) {
      return data.map((item) => ({
        ...item,
        _key: item.symbol,
        expense_ratio_pct: item.expense_ratio != null ? Number(item.expense_ratio) * 100 : 0,
        annual_dividend_yield_pct: item.annual_dividend_yield_pct != null ? Number(item.annual_dividend_yield_pct) : 0,
        ytd_price_change: item.ytd_price_change != null ? Number(item.ytd_price_change) : 0,
      }));
    }
    return data.map((item) => {
      const rawQuality = Number(item.quality_score) || 0;
      const quality = rawQuality > 0 && rawQuality <= 1 ? rawQuality * 100 : rawQuality;
      return {
        ...item,
        _key: item.ticker || item.symbol,
        ticker: item.ticker || item.symbol,
        quality_score: quality,
        pe_ratio_clean: item.pe_ratio != null ? Number(item.pe_ratio) : 0,
        rsi_clean: item.rsi != null ? Number(item.rsi) : 50,
      };
    });
  }, [data, isEtf]);

  const topQualityDisplay = React.useMemo(() => {
    if (!stockAgg?.topQuality) return null;
    const raw = stockAgg.topQuality.value;
    return {
      symbol: stockAgg.topQuality.symbol,
      value: raw > 0 && raw <= 1 ? raw * 100 : raw,
    };
  }, [stockAgg]);

  return (
    <Card className="border border-border/40 bg-card/20 backdrop-blur-md rounded-none shadow-xl overflow-hidden">
      <CardHeader className="p-4 pb-3 border-b border-border/30 bg-muted/10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="w-2 h-2 rounded-full bg-primary shadow-[0_0_8px_rgba(var(--primary),0.6)] animate-pulse" />
            <h2 className="text-xs font-black uppercase tracking-[0.2em] text-foreground">
              {isEtf ? "ETF Comparative Intelligence" : "Equity Hunter Intelligence"}
            </h2>
            <Badge variant="outline" className="text-[10px] font-mono py-0 h-4 border-primary/20 text-primary">
              Chart: Current Page ({data.length} {isEtf ? "Funds" : "Stocks"})
            </Badge>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center rounded-none bg-background/60 p-0.5 border border-border/50">
              <button
                type="button"
                onClick={() => setChartTab("primary")}
                className={cn(
                  "flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider transition-all",
                  chartTab === "primary"
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <BarChart3 className="w-3 h-3" />
                {isEtf ? "Yield vs Fee" : "Quality vs Value"}
              </button>
              <button
                type="button"
                onClick={() => setChartTab("momentum")}
                className={cn(
                  "flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider transition-all",
                  chartTab === "momentum"
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <TrendingUp className="w-3 h-3" />
                {isEtf ? "Performance & RSI" : "Momentum & RSI"}
              </button>
            </div>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsCollapsed((prev) => !prev)}
              className="h-7 px-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground hover:bg-muted/30"
              title={isCollapsed ? "Expand visualization" : "Collapse visualization"}
            >
              {isCollapsed ? (
                <>
                  <ChevronDown className="w-3.5 h-3.5 mr-1" />
                  Show
                </>
              ) : (
                <>
                  <ChevronUp className="w-3.5 h-3.5 mr-1" />
                  Hide
                </>
              )}
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-4 space-y-4">
        {/* Full-Filtered Dataset KPI Strip */}
        {isEtf ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-background/40 border border-border/40 p-3 rounded-none flex flex-col justify-between">
              <span className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground flex items-center gap-1">
                <Layers className="w-3 h-3 text-primary" />
                Total Matching
              </span>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-xl font-black font-mono text-foreground">
                  {totalResults ?? data.length}
                </span>
                <span className="text-[10px] text-muted-foreground font-medium">funds</span>
              </div>
            </div>

            <div className="bg-background/40 border border-border/40 p-3 rounded-none flex flex-col justify-between">
              <span className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground flex items-center gap-1">
                <Percent className="w-3 h-3 text-emerald-500" />
                Top Yield (All Matches)
              </span>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-xl font-black font-mono text-emerald-500">
                  {etfAgg?.topYield ? `${etfAgg.topYield.value.toFixed(2)}%` : "-"}
                </span>
                {etfAgg?.topYield && (
                  <button
                    type="button"
                    onClick={() => onSelectSymbol(etfAgg.topYield!.symbol)}
                    className="text-[10px] font-black font-mono text-primary hover:underline"
                  >
                    {etfAgg.topYield.symbol}
                  </button>
                )}
              </div>
            </div>

            <div className="bg-background/40 border border-border/40 p-3 rounded-none flex flex-col justify-between">
              <span className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-indigo-400" />
                Lowest Expense
              </span>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-xl font-black font-mono text-indigo-400">
                  {etfAgg?.lowestExpense ? `${(etfAgg.lowestExpense.value * 100).toFixed(2)}%` : "-"}
                </span>
                {etfAgg?.lowestExpense && (
                  <button
                    type="button"
                    onClick={() => onSelectSymbol(etfAgg.lowestExpense!.symbol)}
                    className="text-[10px] font-black font-mono text-primary hover:underline"
                  >
                    {etfAgg.lowestExpense.symbol}
                  </button>
                )}
              </div>
            </div>

            <div className="bg-background/40 border border-border/40 p-3 rounded-none flex flex-col justify-between">
              <span className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground flex items-center gap-1">
                <Flame className="w-3 h-3 text-amber-500" />
                Oversold (RSI &lt; 35)
              </span>
              <div className="mt-1 flex items-baseline gap-2">
                <span className={cn(
                  "text-xl font-black font-mono",
                  (etfAgg?.oversoldCount ?? 0) > 0 ? "text-emerald-500" : "text-muted-foreground"
                )}>
                  {etfAgg?.oversoldCount ?? 0}
                </span>
                <span className="text-[10px] text-muted-foreground font-medium">
                  {(etfAgg?.oversoldCount ?? 0) === 1 ? "fund ready" : "funds ready"}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-background/40 border border-border/40 p-3 rounded-none flex flex-col justify-between">
              <span className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground flex items-center gap-1">
                <Layers className="w-3 h-3 text-primary" />
                Total Matching
              </span>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-xl font-black font-mono text-foreground">
                  {totalResults ?? data.length}
                </span>
                <span className="text-[10px] text-muted-foreground font-medium">stocks</span>
              </div>
            </div>

            <div className="bg-background/40 border border-border/40 p-3 rounded-none flex flex-col justify-between">
              <span className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-emerald-500" />
                Top Quality (All Matches)
              </span>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-xl font-black font-mono text-emerald-500">
                  {topQualityDisplay ? `${topQualityDisplay.value.toFixed(0)} / 100` : "-"}
                </span>
                {topQualityDisplay && (
                  <button
                    type="button"
                    onClick={() => onSelectSymbol(topQualityDisplay.symbol)}
                    className="text-[10px] font-black font-mono text-primary hover:underline"
                  >
                    {topQualityDisplay.symbol}
                  </button>
                )}
              </div>
            </div>

            <div className="bg-background/40 border border-border/40 p-3 rounded-none flex flex-col justify-between">
              <span className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-indigo-400" />
                Best Value (Lowest P/E)
              </span>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-xl font-black font-mono text-indigo-400">
                  {stockAgg?.lowestPe ? `${stockAgg.lowestPe.value.toFixed(1)}x` : "-"}
                </span>
                {stockAgg?.lowestPe && (
                  <button
                    type="button"
                    onClick={() => onSelectSymbol(stockAgg.lowestPe!.symbol)}
                    className="text-[10px] font-black font-mono text-primary hover:underline"
                  >
                    {stockAgg.lowestPe.symbol}
                  </button>
                )}
              </div>
            </div>

            <div className="bg-background/40 border border-border/40 p-3 rounded-none flex flex-col justify-between">
              <span className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground flex items-center gap-1">
                <Flame className="w-3 h-3 text-emerald-500" />
                &ldquo;Double Green&rdquo; Signals
              </span>
              <div className="mt-1 flex items-baseline gap-2">
                <span className={cn(
                  "text-xl font-black font-mono",
                  (stockAgg?.doubleGreenCount ?? 0) > 0 ? "text-emerald-500" : "text-muted-foreground"
                )}>
                  {stockAgg?.doubleGreenCount ?? 0}
                </span>
                <span className="text-[10px] text-muted-foreground font-medium">
                  {(stockAgg?.doubleGreenCount ?? 0) === 1 ? "priority target" : "priority targets"}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Collapsible Chart Canvas */}
        <AnimatePresence>
          {!isCollapsed && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.25, ease: "easeInOut" }}
              className="overflow-hidden"
            >
              {chartData.length === 0 ? (
                <div className="h-[240px] flex items-center justify-center text-xs text-muted-foreground italic border border-dashed border-border/40">
                  No {isEtf ? "ETF" : "stock"} data available for visualization.
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[10px] text-muted-foreground px-1 flex-wrap gap-2">
                    <div className="flex items-center gap-4 flex-wrap">
                      {isEtf && chartTab === "primary" && (
                        <>
                          <div className="flex items-center gap-1.5 font-bold">
                            <span className="w-2.5 h-2.5 rounded-none bg-emerald-500" />
                            Dividend Yield (%)
                          </div>
                          <div className="flex items-center gap-1.5 font-bold">
                            <span className="w-2.5 h-2.5 rounded-none bg-indigo-500" />
                            Expense Ratio (%)
                          </div>
                        </>
                      )}
                      {isEtf && chartTab === "momentum" && (
                        <>
                          <div className="flex items-center gap-1.5 font-bold">
                            <span className="w-2.5 h-2.5 rounded-none bg-emerald-500" />
                            Positive YTD
                          </div>
                          <div className="flex items-center gap-1.5 font-bold">
                            <span className="w-2.5 h-2.5 rounded-none bg-rose-500" />
                            Negative YTD
                          </div>
                          <div className="flex items-center gap-1.5 text-[9px] text-muted-foreground">
                            <span className="w-2.5 h-2.5 rounded-none border-2 border-emerald-400 inline-block" />
                            Emerald Outline = Oversold (RSI &lt; 35)
                          </div>
                        </>
                      )}
                      {!isEtf && chartTab === "primary" && (
                        <>
                          <div className="flex items-center gap-1.5 font-bold">
                            <span className="w-2.5 h-2.5 rounded-none bg-emerald-500" />
                            Quality Score (0-100)
                          </div>
                          <div className="flex items-center gap-1.5 font-bold">
                            <span className="w-2.5 h-2.5 rounded-none bg-indigo-500" />
                            P/E Ratio
                          </div>
                        </>
                      )}
                      {!isEtf && chartTab === "momentum" && (
                        <>
                          <div className="flex items-center gap-1.5 font-bold">
                            <span className="w-2.5 h-2.5 rounded-none bg-emerald-500" />
                            Oversold (&lt; 35)
                          </div>
                          <div className="flex items-center gap-1.5 font-bold">
                            <span className="w-2.5 h-2.5 rounded-none bg-amber-500" />
                            Neutral (35 - 65)
                          </div>
                          <div className="flex items-center gap-1.5 font-bold">
                            <span className="w-2.5 h-2.5 rounded-none bg-rose-500" />
                            Overbought (&gt; 65)
                          </div>
                        </>
                      )}
                    </div>
                    <span className="italic text-[10px]">
                      Click any bar to highlight {isEtf ? "fund" : "stock"}
                    </span>
                  </div>

                  <div className="h-[240px] w-full pt-2">
                    <ResponsiveContainer width="100%" height="100%">
                      {isEtf && chartTab === "primary" ? (
                        <BarChart data={chartData} margin={{ top: 10, right: 10, bottom: 20, left: -10 }} barCategoryGap="20%">
                          <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                          <XAxis dataKey="_key" stroke="#71717a" fontSize={10} fontWeight="bold" tickLine={false} axisLine={false} />
                          <YAxis stroke="#71717a" fontSize={10} unit="%" tickLine={false} axisLine={false} />
                          <Tooltip content={<EtfEfficiencyTooltip />} cursor={{ fill: "rgba(255, 255, 255, 0.04)" }} />
                          <Bar
                            dataKey="annual_dividend_yield_pct"
                            name="Dividend Yield"
                            fill="#10b981"
                            radius={[2, 2, 0, 0]}
                            onClick={(item: any) => item?._key && onSelectSymbol(item._key)}
                            cursor="pointer"
                          >
                            {chartData.map((entry, idx) => {
                              const isSelected = selectedSymbol === entry._key;
                              return (
                                <Cell
                                  key={`yield-${idx}`}
                                  fill="#10b981"
                                  fillOpacity={selectedSymbol ? (isSelected ? 1 : 0.3) : 0.85}
                                  stroke={isSelected ? "#ffffff" : "transparent"}
                                  strokeWidth={isSelected ? 2 : 0}
                                />
                              );
                            })}
                          </Bar>
                          <Bar
                            dataKey="expense_ratio_pct"
                            name="Expense Ratio"
                            fill="#6366f1"
                            radius={[2, 2, 0, 0]}
                            onClick={(item: any) => item?._key && onSelectSymbol(item._key)}
                            cursor="pointer"
                          >
                            {chartData.map((entry, idx) => {
                              const isSelected = selectedSymbol === entry._key;
                              return (
                                <Cell
                                  key={`exp-${idx}`}
                                  fill="#6366f1"
                                  fillOpacity={selectedSymbol ? (isSelected ? 1 : 0.3) : 0.85}
                                  stroke={isSelected ? "#ffffff" : "transparent"}
                                  strokeWidth={isSelected ? 2 : 0}
                                />
                              );
                            })}
                          </Bar>
                        </BarChart>
                      ) : isEtf && chartTab === "momentum" ? (
                        <BarChart data={chartData} margin={{ top: 10, right: 10, bottom: 20, left: -10 }} barCategoryGap="25%">
                          <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                          <ReferenceLine y={0} stroke="#52525b" strokeWidth={1} />
                          <XAxis dataKey="_key" stroke="#71717a" fontSize={10} fontWeight="bold" tickLine={false} axisLine={false} />
                          <YAxis stroke="#71717a" fontSize={10} unit="%" tickLine={false} axisLine={false} />
                          <Tooltip content={<EtfMomentumTooltip />} cursor={{ fill: "rgba(255, 255, 255, 0.04)" }} />
                          <Bar
                            dataKey="ytd_price_change"
                            name="YTD Return"
                            radius={[2, 2, 0, 0]}
                            onClick={(item: any) => item?._key && onSelectSymbol(item._key)}
                            cursor="pointer"
                          >
                            {chartData.map((entry, idx) => {
                              const isSelected = selectedSymbol === entry._key;
                              const isPos = (entry.ytd_price_change ?? 0) >= 0;
                              const isOversold = entry.rsi != null && entry.rsi < 35;
                              return (
                                <Cell
                                  key={`ytd-${idx}`}
                                  fill={isPos ? "#10b981" : "#f43f5e"}
                                  fillOpacity={selectedSymbol ? (isSelected ? 1 : 0.3) : 0.85}
                                  stroke={isSelected ? "#ffffff" : isOversold ? "#34d399" : "transparent"}
                                  strokeWidth={isSelected ? 2 : isOversold ? 2 : 0}
                                />
                              );
                            })}
                          </Bar>
                        </BarChart>
                      ) : !isEtf && chartTab === "primary" ? (
                        <BarChart data={chartData} margin={{ top: 10, right: 10, bottom: 20, left: -10 }} barCategoryGap="20%">
                          <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                          <XAxis dataKey="_key" stroke="#71717a" fontSize={10} fontWeight="bold" tickLine={false} axisLine={false} />
                          <YAxis stroke="#71717a" fontSize={10} tickLine={false} axisLine={false} />
                          <Tooltip content={<StockTooltip />} cursor={{ fill: "rgba(255, 255, 255, 0.04)" }} />
                          <Bar
                            dataKey="quality_score"
                            name="Quality Score"
                            fill="#10b981"
                            radius={[2, 2, 0, 0]}
                            onClick={(item: any) => item?._key && onSelectSymbol(item._key)}
                            cursor="pointer"
                          >
                            {chartData.map((entry, idx) => {
                              const isSelected = selectedSymbol === entry._key;
                              return (
                                <Cell
                                  key={`qual-${idx}`}
                                  fill="#10b981"
                                  fillOpacity={selectedSymbol ? (isSelected ? 1 : 0.3) : 0.85}
                                  stroke={isSelected ? "#ffffff" : "transparent"}
                                  strokeWidth={isSelected ? 2 : 0}
                                />
                              );
                            })}
                          </Bar>
                          <Bar
                            dataKey="pe_ratio_clean"
                            name="P/E Ratio"
                            fill="#6366f1"
                            radius={[2, 2, 0, 0]}
                            onClick={(item: any) => item?._key && onSelectSymbol(item._key)}
                            cursor="pointer"
                          >
                            {chartData.map((entry, idx) => {
                              const isSelected = selectedSymbol === entry._key;
                              return (
                                <Cell
                                  key={`pe-${idx}`}
                                  fill="#6366f1"
                                  fillOpacity={selectedSymbol ? (isSelected ? 1 : 0.3) : 0.85}
                                  stroke={isSelected ? "#ffffff" : "transparent"}
                                  strokeWidth={isSelected ? 2 : 0}
                                />
                              );
                            })}
                          </Bar>
                        </BarChart>
                      ) : (
                        <BarChart data={chartData} margin={{ top: 10, right: 10, bottom: 20, left: -10 }} barCategoryGap="25%">
                          <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                          <ReferenceLine y={35} stroke="#10b981" strokeDasharray="3 3" strokeOpacity={0.6} />
                          <ReferenceLine y={65} stroke="#f43f5e" strokeDasharray="3 3" strokeOpacity={0.6} />
                          <XAxis dataKey="_key" stroke="#71717a" fontSize={10} fontWeight="bold" tickLine={false} axisLine={false} />
                          <YAxis domain={[0, 100]} stroke="#71717a" fontSize={10} tickLine={false} axisLine={false} />
                          <Tooltip content={<StockTooltip />} cursor={{ fill: "rgba(255, 255, 255, 0.04)" }} />
                          <Bar
                            dataKey="rsi_clean"
                            name="RSI (14D)"
                            radius={[2, 2, 0, 0]}
                            onClick={(item: any) => item?._key && onSelectSymbol(item._key)}
                            cursor="pointer"
                          >
                            {chartData.map((entry, idx) => {
                              const isSelected = selectedSymbol === entry._key;
                              const rsi = entry.rsi_clean;
                              const color = rsi < 35 ? "#10b981" : rsi > 65 ? "#f43f5e" : "#f59e0b";
                              return (
                                <Cell
                                  key={`rsi-${idx}`}
                                  fill={color}
                                  fillOpacity={selectedSymbol ? (isSelected ? 1 : 0.3) : 0.85}
                                  stroke={isSelected ? "#ffffff" : "transparent"}
                                  strokeWidth={isSelected ? 2 : 0}
                                />
                              );
                            })}
                          </Bar>
                        </BarChart>
                      )}
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </CardContent>
    </Card>
  );
}
