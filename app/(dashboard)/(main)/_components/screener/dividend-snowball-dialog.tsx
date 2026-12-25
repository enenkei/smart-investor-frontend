"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import {
  Sparkles,
  Loader2,
  AlertTriangle,
  ShieldCheck,
  Snowflake,
  Flame,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { getTickerForComparison } from "@/controllers/stock-data-controller";
import { analyzeDividendSnowball } from "@/controllers/ai-controller";
import { normalizeMaybeDecimalPercent } from "@/lib/mappers/asset-normalizer";
import {
  simulateDividendSnowball,
  type YearSnapshot,
} from "@/lib/finance/dividend-snowball";
import { TickerCombobox } from "@/components/shared/ticker-combobox";
import { DividendSnowballCharts } from "./dividend-snowball-charts";
import { toast } from "sonner";

export type { YearSnapshot };

interface DividendSnowballDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTicker?: string;
  initialYield?: number;
  initialDivCagr?: number;
}

const PRESETS = [
  { label: "🏆 SCHD (3.5% Div Growth)", symbol: "SCHD", yield: 3.5, divGrowth: 8.5, appreciation: 5.0, accent: "hover:bg-emerald-500/10 hover:text-emerald-400" },
  { label: "📈 VOO (1.4% Index)", symbol: "VOO", yield: 1.4, divGrowth: 6.5, appreciation: 7.5, accent: "hover:bg-primary/10 hover:text-primary" },
  { label: "💵 JEPI (7.5% Income)", symbol: "JEPI", yield: 7.5, divGrowth: 2.0, appreciation: 2.0, accent: "hover:bg-amber-500/10 hover:text-amber-400" },
  { label: "🔥 FEPI (25% Yield, -8% NAV Decay)", symbol: "FEPI", yield: 25.0, divGrowth: 0.0, appreciation: -8.0, accent: "hover:bg-rose-500/10 hover:text-rose-400" },
  { label: "🏢 Realty Income (5.2% Monthly)", symbol: "O", yield: 5.2, divGrowth: 3.5, appreciation: 3.0, accent: "hover:bg-indigo-500/10 hover:text-indigo-400" },
];

export function DividendSnowballDialog({
  open,
  onOpenChange,
  initialTicker,
  initialYield,
  initialDivCagr,
}: DividendSnowballDialogProps) {
  const [tickerSymbol, setTickerSymbol] = React.useState(initialTicker || "SCHD");
  const [startingPrincipal, setStartingPrincipal] = React.useState(10000);
  const [monthlyContribution, setMonthlyContribution] = React.useState(500);
  const [dividendYieldPct, setDividendYieldPct] = React.useState(
    normalizeMaybeDecimalPercent(initialYield) ?? 3.5
  );
  const [dividendGrowthRatePct, setDividendGrowthRatePct] = React.useState(
    normalizeMaybeDecimalPercent(initialDivCagr) ?? 7.5
  );
  const [priceGrowthRatePct, setPriceGrowthRatePct] = React.useState(5.0);
  const [years, setYears] = React.useState(20);
  const [dripEnabled, setDripEnabled] = React.useState(true);
  const [targetMonthlyIncome, setTargetMonthlyIncome] = React.useState(2000);

  const [loadingTicker, setLoadingTicker] = React.useState(false);
  const [analyzing, setAnalyzing] = React.useState(false);
  const [aiAnalysis, setAiAnalysis] = React.useState<any>(null);

  const fetchTickerStats = React.useCallback(async (sym: string) => {
    if (!sym) return;
    setLoadingTicker(true);
    const item = await getTickerForComparison(sym);
    setLoadingTicker(false);
    if (item) {
      if (item.divYield != null) {
        const y = Number(item.divYield.toFixed(2));
        setDividendYieldPct(y);
        if (y > 10) {
          setPriceGrowthRatePct(-8.0);
          setDividendGrowthRatePct(0);
        }
      }
      if (item.divCagr5y != null) {
        setDividendGrowthRatePct(Number(item.divCagr5y.toFixed(2)));
      }
    }
  }, []);

  React.useEffect(() => {
    if (!open) return;

    const normalizedYield = normalizeMaybeDecimalPercent(initialYield);
    if (normalizedYield != null) {
      const y = Number(normalizedYield.toFixed(2));
      setDividendYieldPct(y);
      if (y > 10) {
        setPriceGrowthRatePct(-8.0);
        setDividendGrowthRatePct(0);
      }
    }
    const normalizedCagr = normalizeMaybeDecimalPercent(initialDivCagr);
    if (normalizedCagr != null) {
      setDividendGrowthRatePct(Number(normalizedCagr.toFixed(2)));
    }
    if (initialTicker) {
      setTickerSymbol(initialTicker);
      fetchTickerStats(initialTicker);
    } else if (initialYield == null && initialDivCagr == null) {
      setTickerSymbol("SCHD");
      setDividendYieldPct(3.5);
      setDividendGrowthRatePct(7.5);
      setPriceGrowthRatePct(5.0);
    }
  }, [open, initialTicker, initialYield, initialDivCagr, fetchTickerStats]);

  const simulation = React.useMemo(
    () =>
      simulateDividendSnowball({
        startingPrincipal,
        monthlyContribution,
        dividendYieldPct,
        dividendGrowthRatePct,
        priceGrowthRatePct,
        years,
        dripEnabled,
      }),
    [
      startingPrincipal,
      monthlyContribution,
      dividendYieldPct,
      dividendGrowthRatePct,
      priceGrowthRatePct,
      years,
      dripEnabled,
    ]
  );

  const handleRunAiCoach = async () => {
    setAnalyzing(true);
    const res = await analyzeDividendSnowball({
      tickerSymbol,
      startingPrincipal,
      monthlyContribution,
      initialYieldPct: dividendYieldPct,
      annualDivGrowthPct: dividendGrowthRatePct,
      annualAppreciationPct: priceGrowthRatePct,
      years,
      dripEnabled,
      targetMonthlyIncome,
      finalPortfolioValue: simulation.finalPortfolioValue,
      finalAnnualDividends: simulation.finalAnnualDividends,
      finalMonthlyDividends: simulation.finalMonthlyDividends,
      crossoverYear: simulation.crossoverYear,
      yieldOnCostPct: simulation.finalYieldOnCost,
      totalContributed: simulation.totalContributed,
      totalDividendsEarned: simulation.cumulativeDividends,
    });
    setAnalyzing(false);

    if (res.ok && res.data) {
      setAiAnalysis(res.data);
    } else {
      toast.error(res.error || "Coaching analysis failed");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[92vh] overflow-y-auto bg-card/95 backdrop-blur-2xl border-border/60 rounded-xl shadow-2xl p-6 sm:p-8 custom-scrollbar">
        <DialogHeader className="border-b border-border/50 pb-4">
          <DialogTitle className="flex items-center justify-between text-xl font-black uppercase tracking-tight text-primary">
            <div className="flex items-center gap-2.5">
              <div className="p-1.5 bg-emerald-500/10 rounded-lg border border-emerald-500/20">
                <Snowflake className="w-5 h-5 text-emerald-400" />
              </div>
              <span>Dividend Snowball & DRIP Simulator</span>
            </div>
            <Badge
              variant="outline"
              className="text-xs font-mono font-bold uppercase tracking-wider px-3 py-1 bg-emerald-500/5 text-emerald-400 border-emerald-500/20"
            >
              Long-Term Compounding Engine
            </Badge>
          </DialogTitle>
        </DialogHeader>

        {/* Quick Presets & Shared TickerCombobox */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
          <div className="flex items-center gap-2">
            <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">
              Asset / Presets:
            </span>
            <TickerCombobox
              value={tickerSymbol}
              onChange={setTickerSymbol}
              onSelect={(sym) => {
                setAiAnalysis(null);
                fetchTickerStats(sym);
              }}
              loading={loadingTicker}
              placeholder="e.g. FEPI, SCHD"
              inputClassName="h-7 w-28 sm:w-36 text-xs"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((preset) => (
              <Button
                key={preset.symbol}
                size="sm"
                variant="outline"
                onClick={() => {
                  setTickerSymbol(preset.symbol);
                  setDividendYieldPct(preset.yield);
                  setDividendGrowthRatePct(preset.divGrowth);
                  setPriceGrowthRatePct(preset.appreciation);
                  setAiAnalysis(null);
                }}
                className={cn("text-xs font-bold h-7 px-2.5 border-border/60", preset.accent)}
              >
                {preset.label}
              </Button>
            ))}
          </div>
        </div>

        {/* Inputs Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 bg-background/40 rounded-xl border border-border/50">
          <div className="space-y-3">
            <div>
              <div className="flex justify-between items-center text-xs mb-1">
                <span className="font-semibold text-muted-foreground">Starting Principal:</span>
                <span className="font-mono font-bold text-foreground">
                  ${startingPrincipal.toLocaleString()}
                </span>
              </div>
              <Slider
                value={[startingPrincipal]}
                min={1000}
                max={250000}
                step={1000}
                onValueChange={([v]) => { setStartingPrincipal(v); setAiAnalysis(null); }}
              />
            </div>

            <div>
              <div className="flex justify-between items-center text-xs mb-1">
                <span className="font-semibold text-muted-foreground">Monthly Contribution:</span>
                <span className="font-mono font-bold text-primary">
                  ${monthlyContribution.toLocaleString()}/mo
                </span>
              </div>
              <Slider
                value={[monthlyContribution]}
                min={0}
                max={5000}
                step={50}
                onValueChange={([v]) => { setMonthlyContribution(v); setAiAnalysis(null); }}
              />
            </div>

            <div>
              <div className="flex justify-between items-center text-xs mb-1">
                <span className="font-semibold text-muted-foreground">Investment Horizon:</span>
                <span className="font-mono font-bold text-foreground">{years} Years</span>
              </div>
              <Slider
                value={[years]}
                min={5}
                max={30}
                step={1}
                onValueChange={([v]) => { setYears(v); setAiAnalysis(null); }}
              />
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <div className="flex justify-between items-center text-xs mb-1">
                <span className="font-semibold text-muted-foreground">Current Dividend Yield:</span>
                <span className="font-mono font-bold text-emerald-400">
                  {dividendYieldPct.toFixed(2)}%
                </span>
              </div>
              <Slider
                value={[dividendYieldPct]}
                min={0.5}
                max={40.0}
                step={0.1}
                onValueChange={([v]) => {
                  setDividendYieldPct(v);
                  if (v > 10 && priceGrowthRatePct > 0) {
                    setPriceGrowthRatePct(-8.0);
                    setDividendGrowthRatePct(0);
                  }
                  setAiAnalysis(null);
                }}
              />
            </div>

            <div>
              <div className="flex justify-between items-center text-xs mb-1">
                <span className="font-semibold text-muted-foreground">
                  Annual Dividend Growth (CAGR):
                </span>
                <span
                  className={cn(
                    "font-mono font-bold",
                    dividendGrowthRatePct < 0 ? "text-amber-400" : "text-foreground"
                  )}
                >
                  {dividendGrowthRatePct > 0
                    ? `+${dividendGrowthRatePct.toFixed(1)}%`
                    : `${dividendGrowthRatePct.toFixed(1)}%`}
                </span>
              </div>
              <Slider
                value={[dividendGrowthRatePct]}
                min={-15.0}
                max={20.0}
                step={0.5}
                onValueChange={([v]) => { setDividendGrowthRatePct(v); setAiAnalysis(null); }}
              />
            </div>

            <div>
              <div className="flex justify-between items-center text-xs mb-1">
                <span className="font-semibold text-muted-foreground">Expected Price Growth:</span>
                <span
                  className={cn(
                    "font-mono font-bold",
                    priceGrowthRatePct < 0 ? "text-amber-400" : "text-foreground"
                  )}
                >
                  {priceGrowthRatePct > 0
                    ? `+${priceGrowthRatePct.toFixed(1)}%`
                    : `${priceGrowthRatePct.toFixed(1)}%`}
                  {priceGrowthRatePct < 0 ? " (NAV Decay)" : ""}
                </span>
              </div>
              <Slider
                value={[priceGrowthRatePct]}
                min={-20.0}
                max={15.0}
                step={0.5}
                onValueChange={([v]) => { setPriceGrowthRatePct(v); setAiAnalysis(null); }}
              />
            </div>

            <div className="pt-0.5 border-t border-border/40 flex items-center justify-between text-[11px]">
              <span className="text-muted-foreground font-semibold">Implied Total Return:</span>
              <span
                className={cn(
                  "font-mono font-bold",
                  dividendYieldPct + priceGrowthRatePct > 20
                    ? "text-rose-400"
                    : "text-emerald-400"
                )}
              >
                {dividendYieldPct + priceGrowthRatePct > 0
                  ? `+${(dividendYieldPct + priceGrowthRatePct).toFixed(1)}%`
                  : `${(dividendYieldPct + priceGrowthRatePct).toFixed(1)}%`}{" "}
                / yr
              </span>
            </div>
          </div>

          <div className="space-y-3.5 flex flex-col justify-between bg-muted/10 p-3 rounded-lg border border-border/40">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-foreground block">DRIP Reinvestment</span>
                <span className="text-[10px] text-muted-foreground">
                  Automatically buy more shares with dividends
                </span>
              </div>
              <Switch
                checked={dripEnabled}
                onCheckedChange={(c) => { setDripEnabled(c); setAiAnalysis(null); }}
              />
            </div>

            <div>
              <div className="flex justify-between items-center text-xs mb-1">
                <span className="font-semibold text-muted-foreground">Target Monthly Income:</span>
                <span className="font-mono font-black text-amber-400">
                  ${targetMonthlyIncome.toLocaleString()}/mo
                </span>
              </div>
              <Slider
                value={[targetMonthlyIncome]}
                min={500}
                max={50000}
                step={250}
                onValueChange={([v]) => { setTargetMonthlyIncome(v); setAiAnalysis(null); }}
              />
            </div>

            <Button
              size="sm"
              onClick={handleRunAiCoach}
              disabled={analyzing}
              className="w-full h-8 text-xs font-bold uppercase tracking-wider bg-primary hover:bg-primary/90 text-primary-foreground flex items-center justify-center gap-1.5"
            >
              {analyzing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Analyzing Strategy...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  <span>AI Strategy Coaching</span>
                </>
              )}
            </Button>
          </div>
        </div>

        {/* High-Yield Reality Check Banner */}
        {dividendYieldPct > 10 && (
          <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-start justify-between gap-3 text-xs text-amber-200 animate-in fade-in duration-300">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <span className="font-bold text-amber-300">
                  High-Yield Option Strategy (Yield &gt; 10%):
                </span>
                <p className="text-muted-foreground text-[11px] leading-relaxed">
                  Covered-call ETFs (FEPI, CONY, QYLD) sell equity upside to pay out option premiums, which naturally leads to NAV erosion (-5% to -12%/yr). Modeling positive price growth creates unrealistic exponential projections.
                </p>
              </div>
            </div>
            {priceGrowthRatePct >= 0 && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setPriceGrowthRatePct(-8.0);
                  setDividendGrowthRatePct(0.0);
                }}
                className="shrink-0 h-7 text-[11px] px-2.5 border-amber-500/40 hover:bg-amber-500/20 text-amber-300 font-bold"
              >
                Apply Realistic NAV Decay (-8%)
              </Button>
            )}
          </div>
        )}

        {/* Live Scorecard KPI Highlights */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-lg bg-background/50 border border-border/50 space-y-1">
            <span className="text-[10px] uppercase font-bold text-muted-foreground block">
              Projected Portfolio Value
            </span>
            <span className="text-xl font-black font-mono text-foreground tracking-tight">
              ${simulation.finalPortfolioValue.toLocaleString()}
            </span>
            <span className="text-[10px] text-muted-foreground block">
              Out of Pocket: ${simulation.totalContributed.toLocaleString()}
            </span>
          </div>

          <div className="p-3.5 rounded-lg bg-background/50 border border-border/50 space-y-1">
            <span className="text-[10px] uppercase font-bold text-muted-foreground block">
              Monthly Passive Income
            </span>
            <span className="text-xl font-black font-mono text-emerald-400 tracking-tight">
              ${simulation.finalMonthlyDividends.toLocaleString()}/mo
            </span>
            <span className="text-[10px] text-muted-foreground block">
              ${simulation.finalAnnualDividends.toLocaleString()} / year
            </span>
          </div>

          <div className="p-3.5 rounded-lg bg-background/50 border border-border/50 space-y-1">
            <span className="text-[10px] uppercase font-bold text-muted-foreground block">
              Effective Yield on Cost
            </span>
            <span className="text-xl font-black font-mono text-primary tracking-tight">
              {simulation.finalYieldOnCost}%
            </span>
            <span className="text-[10px] text-muted-foreground block">
              Annual Dividends ÷ Cash Saved
            </span>
          </div>

          <div className="p-3.5 rounded-lg bg-background/50 border border-border/50 space-y-1">
            <span className="text-[10px] uppercase font-bold text-muted-foreground block">
              The Crossover Point
            </span>
            {simulation.crossoverYear ? (
              <>
                <span className="text-xl font-black font-mono text-amber-400 tracking-tight flex items-center gap-1">
                  <Flame className="w-5 h-5 text-amber-500" />
                  Year {simulation.crossoverYear}
                </span>
                <span className="text-[10px] text-emerald-400 font-semibold block">
                  Dividends surpass personal savings!
                </span>
              </>
            ) : (
              <>
                <span className="text-sm font-bold text-muted-foreground block pt-1">
                  Horizon too short
                </span>
                <span className="text-[10px] text-muted-foreground block">
                  Increase time or contribution
                </span>
              </>
            )}
          </div>
        </div>

        {/* AI Coaching Assessment */}
        {aiAnalysis && (
          <div className="space-y-3 p-5 rounded-xl bg-gradient-to-br from-emerald-500/10 via-background/40 to-background border border-emerald-500/30 shadow-xl animate-in fade-in slide-in-from-top-3 duration-500">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/40 pb-2.5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
                <span className="text-xs font-black uppercase tracking-wider text-foreground">
                  AI Financial Independence Assessment
                </span>
              </div>
              <Badge
                variant="outline"
                className="text-xs font-mono font-bold bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
              >
                {aiAnalysis.status}
              </Badge>
            </div>

            <p className="text-xs text-muted-foreground leading-relaxed">
              {aiAnalysis.executiveSummary}
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1 text-xs">
              <div className="p-3 rounded-lg bg-background/50 border border-border/40 space-y-1">
                <span className="font-bold text-primary uppercase text-[10px] tracking-wider block">
                  Crossover & DRIP Power
                </span>
                <p className="text-muted-foreground leading-relaxed">
                  {aiAnalysis.crossoverMilestoneInsight}
                </p>
              </div>

              <div className="p-3 rounded-lg bg-background/50 border border-border/40 space-y-1">
                <span className="font-bold text-amber-400 uppercase text-[10px] tracking-wider block">
                  Snowball Acceleration Levers
                </span>
                <ul className="list-disc pl-3 text-muted-foreground space-y-1 marker:text-amber-400">
                  {aiAnalysis.accelerationLevers?.map((lev: string, i: number) => (
                    <li key={i}>{lev}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}

        <DividendSnowballCharts
          schedule={simulation.schedule}
          years={years}
          targetMonthlyIncome={targetMonthlyIncome}
        />
      </DialogContent>
    </Dialog>
  );
}
