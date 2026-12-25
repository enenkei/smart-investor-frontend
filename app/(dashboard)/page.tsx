"use client";

import React, { Suspense } from "react";
import { UnifiedScreener } from "./(main)/_components/unified-screener";
import { WatchlistSheet } from "./(main)/_components/watchlist-sheet";
import { ComparisonDialog } from "./(main)/_components/screener/comparison-dialog";
import { EtfOverlapDialog } from "./(main)/_components/screener/etf-overlap-dialog";
import { DividendSnowballDialog } from "./(main)/_components/screener/dividend-snowball-dialog";
import { AnalysisDialog } from "./(main)/_components/screener/analysis-dialog";
import { SCREENER_CONFIGS } from "./(main)/_components/screener/screener-configs";
import { useScreenerDialogStore } from "@/lib/store/use-screener-dialog-store";
import { useCopilotStore } from "@/lib/store/use-copilot-store";
import { toast } from "sonner";

export default function DashboardPage() {
  const {
    watchlistOpen,
    setWatchlistOpen,
    compare,
    openCompare,
    setCompareOpen,
    overlap,
    setOverlapOpen,
    snowball,
    openSnowball,
    setSnowballOpen,
    analysis,
    startAnalysis,
    resolveAnalysis,
    closeAnalysis,
  } = useScreenerDialogStore();
  const askCopilot = useCopilotStore((s) => s.askCopilot);

  const handleRefreshAnalysis = async () => {
    if (!analysis.rawRow || !analysis.assetType) return;
    const mode = analysis.assetType === "ETF" ? "etf" : "stock";
    const cfg = SCREENER_CONFIGS[mode];
    const sym = analysis.result?.symbol || analysis.rawRow[cfg.symbolField];
    if (!sym) return;

    startAnalysis(sym, analysis.assetType, analysis.rawRow);
    const res = await cfg.runAnalysis(analysis.rawRow, { forceRefresh: true });
    if (res.ok) {
      resolveAnalysis(res.data, res.cachedAt ?? null);
      toast.success(`Refreshed AI analysis for ${sym}`);
    } else {
      closeAnalysis();
      toast.error(res.error || "Failed to refresh analysis");
    }
  };

  return (
    <div className="flex h-full relative">
      <Suspense
        fallback={
          <div className="flex-1 flex items-center justify-center text-xs text-muted-foreground uppercase tracking-widest">
            Loading Screener...
          </div>
        }
      >
        <UnifiedScreener />
      </Suspense>

      <WatchlistSheet open={watchlistOpen} onOpenChange={setWatchlistOpen} />

      <ComparisonDialog
        open={compare.open}
        onOpenChange={setCompareOpen}
        initialSymbolA={compare.symbolA}
        initialSymbolB={compare.symbolB}
      />

      <EtfOverlapDialog
        open={overlap.open}
        onOpenChange={setOverlapOpen}
        initialSymbol={overlap.initialSymbol}
      />

      <DividendSnowballDialog
        open={snowball.open}
        onOpenChange={setSnowballOpen}
        initialTicker={snowball.ticker}
        initialYield={snowball.yield}
        initialDivCagr={snowball.cagr}
      />

      <AnalysisDialog
        open={analysis.open}
        onOpenChange={(open) => {
          if (!open) closeAnalysis();
        }}
        analysisResult={analysis.result}
        analyzingSymbol={analysis.analyzingSymbol}
        cachedAt={analysis.cachedAt}
        onRefresh={analysis.rawRow ? handleRefreshAnalysis : undefined}
        onCompare={(sym) => {
          closeAnalysis();
          openCompare(sym);
        }}
        onSimulateSnowball={(sym) => {
          closeAnalysis();
          openSnowball({ ticker: sym });
        }}
        onAskCopilot={(sym) => {
          closeAnalysis();
          askCopilot(
            `Deep-dive on ${sym}: compare its valuation and quality against sector peers, check recent news sentiment, and explain how it fits into a long-term investment strategy.`,
            { activeSymbol: sym }
          );
        }}
      />
    </div>
  );
}
