"use client";

import * as React from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ChevronDown, ChevronUp, FlaskConical, ArrowRight } from "lucide-react";
import { TickerCombobox } from "@/components/shared/ticker-combobox";
import {
  getTickerForComparison,
  type ComparisonItem,
} from "@/controllers/stock-data-controller";
import {
  simulateWhatIfAddition,
  type PortfolioPositionInput,
} from "@/lib/finance/portfolio-summary";
import { normalizeMaybeDecimalPercent } from "@/lib/mappers/asset-normalizer";
import { cn } from "@/lib/utils";

interface WhatIfSimulatorProps {
  portfolioName: string;
  assets: any[];
}

export function WhatIfSimulator({ portfolioName, assets }: WhatIfSimulatorProps) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [symbolInput, setSymbolInput] = React.useState("SCHD");
  const [allocationDollars, setAllocationDollars] = React.useState(5000);
  const [candidate, setCandidate] = React.useState<ComparisonItem | null>(null);
  const [loading, setLoading] = React.useState(false);

  const loadCandidate = React.useCallback(async (sym: string) => {
    if (!sym) return;
    setLoading(true);
    const item = await getTickerForComparison(sym);
    setCandidate(item);
    setLoading(false);
  }, []);

  const currentPositions = React.useMemo<PortfolioPositionInput[]>(() => {
    return assets.map((a) => ({
      symbol: a.symbol,
      shares: Number(a.shares ?? 0),
      price: a.current_price != null ? Number(a.current_price) : a.price != null ? Number(a.price) : null,
      dividendYieldPct: normalizeMaybeDecimalPercent(a.dividend_yield ?? a.dividendYield),
      beta: a.beta != null ? Number(a.beta) : null,
      sector: a.sector || "Other",
    }));
  }, [assets]);

  const simulation = React.useMemo(() => {
    if (!candidate) return null;
    return simulateWhatIfAddition(currentPositions, {
      symbol: candidate.symbol,
      price: candidate.price,
      dividendYieldPct: candidate.divYield,
      beta: candidate.beta,
      sector: candidate.sectorOrClass,
      allocationDollars,
    });
  }, [currentPositions, candidate, allocationDollars]);

  return (
    <Card className="bg-card/20 backdrop-blur-xl border border-border/50 rounded-none">
      <CardHeader className="p-4 flex flex-row items-center justify-between space-y-0">
        <div className="flex items-center gap-2.5">
          <FlaskConical className="w-4 h-4 text-emerald-400" />
          <div>
            <span className="text-xs font-black uppercase tracking-widest text-foreground">
              What-If Allocation Simulator
            </span>
            <p className="text-[11px] text-muted-foreground">
              Preview how adding a ticker impacts {portfolioName || "your portfolio"} before committing
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setIsOpen((prev) => !prev)}
          className="h-7 px-2.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground"
        >
          {isOpen ? (
            <>
              <ChevronUp className="w-3.5 h-3.5 mr-1" />
              Hide
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5 mr-1" />
              Open Simulator
            </>
          )}
        </Button>
      </CardHeader>

      {isOpen && (
        <CardContent className="p-4 pt-0 space-y-4 border-t border-border/40">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 items-end">
            <div>
              <label className="text-[10px] font-black uppercase tracking-wider text-muted-foreground mb-1 block">
                Candidate Ticker
              </label>
              <TickerCombobox
                value={symbolInput}
                onChange={setSymbolInput}
                onSelect={(sym) => loadCandidate(sym)}
                loading={loading}
                placeholder="e.g. SCHD, VOO, MSFT"
              />
            </div>

            <div>
              <label className="text-[10px] font-black uppercase tracking-wider text-muted-foreground mb-1 block">
                Simulated Addition ($)
              </label>
              <Input
                type="number"
                min={100}
                step={500}
                value={allocationDollars}
                onChange={(e) => setAllocationDollars(Math.max(0, Number(e.target.value) || 0))}
                className="font-mono font-bold text-sm bg-background/50 border-border/60"
              />
            </div>

            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              {candidate ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="outline" className="font-mono text-[10px]">
                    {candidate.symbol} · {candidate.type}
                  </Badge>
                  <span>Yield: {candidate.divYield != null ? `${candidate.divYield.toFixed(2)}%` : "N/A"}</span>
                  <span>Beta: {candidate.beta != null ? candidate.beta.toFixed(2) : "N/A"}</span>
                </div>
              ) : (
                <span className="italic">Load a ticker to preview impact</span>
              )}
            </div>
          </div>

          {simulation && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3 bg-background/40 border border-border/40 space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
                  Weighted Dividend Yield
                </span>
                <div className="flex items-center gap-2 font-mono text-sm font-black">
                  <span>{simulation.before.weightedYieldPct.toFixed(2)}%</span>
                  <ArrowRight className="w-3.5 h-3.5 text-muted-foreground" />
                  <span className="text-emerald-400">{simulation.after.weightedYieldPct.toFixed(2)}%</span>
                  <span
                    className={cn(
                      "text-[10px] ml-auto",
                      simulation.deltaYieldPct >= 0 ? "text-emerald-400" : "text-rose-400"
                    )}
                  >
                    {simulation.deltaYieldPct >= 0 ? "+" : ""}
                    {simulation.deltaYieldPct.toFixed(2)}%
                  </span>
                </div>
                <span className="text-[10px] text-muted-foreground block font-mono">
                  Est. Annual Income: ${simulation.before.annualDividendIncome.toLocaleString()} → $
                  {simulation.after.annualDividendIncome.toLocaleString()}
                </span>
              </div>

              <div className="p-3 bg-background/40 border border-border/40 space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
                  Portfolio Beta (Risk)
                </span>
                <div className="flex items-center gap-2 font-mono text-sm font-black">
                  <span>{simulation.before.weightedBeta ?? "N/A"}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-muted-foreground" />
                  <span className="text-primary">{simulation.after.weightedBeta ?? "N/A"}</span>
                  {simulation.deltaBeta != null && (
                    <span
                      className={cn(
                        "text-[10px] ml-auto",
                        simulation.deltaBeta <= 0 ? "text-emerald-400" : "text-amber-400"
                      )}
                    >
                      {simulation.deltaBeta > 0 ? "+" : ""}
                      {simulation.deltaBeta.toFixed(2)}
                    </span>
                  )}
                </div>
                <span className="text-[10px] text-muted-foreground block font-mono">
                  New Total Value: ${simulation.after.totalValue.toLocaleString()}
                </span>
              </div>

              <div className="p-3 bg-background/40 border border-border/40 space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
                  Top Sector Exposure (After)
                </span>
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {simulation.after.sectorWeights.slice(0, 3).map((s) => (
                    <Badge key={s.sector} variant="outline" className="text-[10px] font-mono">
                      {s.sector}: {s.weightPct}%
                    </Badge>
                  ))}
                </div>
              </div>
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}
