"use client";

import React, { Suspense } from "react";
import { UnifiedScreener } from "./(main)/_components/unified-screener";
import { WatchlistSheet } from "./(main)/_components/watchlist-sheet";
import { ComparisonDialog } from "./(main)/_components/screener/comparison-dialog";
import { EtfOverlapDialog } from "./(main)/_components/screener/etf-overlap-dialog";
import { DividendSnowballDialog } from "./(main)/_components/screener/dividend-snowball-dialog";
import { AnalysisDialog } from "./(main)/_components/screener/analysis-dialog";
import { useScreenerDialogStore } from "@/lib/store/use-screener-dialog-store";

export default function DashboardPage() {
  const {
    watchlistOpen,
    setWatchlistOpen,
    compare,
    setCompareOpen,
    overlap,
    setOverlapOpen,
    snowball,
    setSnowballOpen,
    analysis,
    closeAnalysis,
  } = useScreenerDialogStore();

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
      />
    </div>
  );
}
