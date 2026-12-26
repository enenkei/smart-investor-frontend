"use client";

import React, { useState, useTransition } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

import {
    Plus,
    Loader2,
    Zap,
    Activity,
    Scale,
    FolderPlus
} from "lucide-react";
import SuggestRebuildDialog from "./suggest-rebuild-dialog";
import ManualPortfolioDialog from "./manual-portfolio-dialog";

import { addAsset, PortfolioCandidate, getPortfolioCandidates, savePerformanceResultToPortfolio } from "@/lib/actions/assets";
import { toast } from "sonner";
import PortfolioOptimizerDialog from "./portfolio-optimizer-dialog";
import { OptimizedPortfolio } from "@/lib/data-types";
import UserPortfolio from "./portfolio/user-portfolio";
import {
    useWatchlistQuery,
    useUserAssetsQuery,
    useUserPortfoliosQuery,
    useInvalidatePortfolioQueries,
} from "@/lib/queries/use-portfolio-queries";
import Watchlist from "./watchlist";
import PerformanceTrackerDialog from "./performance-tracker-dialog";
import { TickerCombobox } from "@/components/shared/ticker-combobox";
import { WhatIfSimulator } from "./what-if-simulator";
import { useCopilotStore } from "@/lib/store/use-copilot-store";
import { Sparkles } from "lucide-react";

const BuildPortfolio = () => {
    const [newSymbol, setNewSymbol] = useState("");
    const [isPending, startTransition] = useTransition();
    const { data: watchlist = [] } = useWatchlistQuery();
    const { data: userAssets = [] } = useUserAssetsQuery();
    const { data: userPortfolios = [] } = useUserPortfoliosQuery();
    const { invalidateWatchlist, invalidateUserPortfolios, invalidateUserAssets } = useInvalidatePortfolioQueries();

    // Portfolio optimizer state
    const [dialogOpen, setDialogOpen] = useState(false);
    const [manualDialogOpen, setManualDialogOpen] = useState(false);

    const [candidates, setCandidates] = useState<PortfolioCandidate[]>([]);
    const [candidatesLoading, setCandidatesLoading] = useState(false);
    const [optimizationResult, setOptimizationResult] = useState<OptimizedPortfolio | null>(null);
    const [selectedTickers, setSelectedTickers] = useState<string[]>([]);
    const [portfolio_id, setPortfolio_id] = useState<number>(0);
    const askCopilot = useCopilotStore((s) => s.askCopilot);

    // Performance tracker states
    const [performanceDialogOpen, setPerformanceDialogOpen] = useState(false);
    const [performanceResult, setPerformanceResult] = useState<any | null>(null);
    const [isTrackingPerformance, setIsTrackingPerformance] = useState(false);

    // Suggest rebuild state
    const [rebuildDialogOpen, setRebuildDialogOpen] = useState(false);

    // Health score check (disable Rebuild if Score >= 85)
    const currentPortfolio = userPortfolios.find(p => p.id === portfolio_id);
    const currentScore = currentPortfolio?.performance_tracking
        ? (currentPortfolio.performance_tracking as any).health?.score
        : null;
    const isHealthExcellent = currentScore !== null && currentScore >= 85;

    const handleSuggestRebuild = () => {
        if (!portfolio_id) {
            toast.error("Please select a portfolio to track performance.");
            return;
        }
        setRebuildDialogOpen(true);
    };

    const handleTrackPerformance = async () => {
        if (!portfolio_id) {
            toast.error("Please select a portfolio to track performance.");
            return;
        }

        // 24h caching check
        const currentPortfolio = userPortfolios.find(p => p.id === portfolio_id);
        if (currentPortfolio && currentPortfolio.performance_tracking && currentPortfolio.updated_at) {
            const updatedAt = new Date(currentPortfolio.updated_at);
            const now = new Date();
            const diffHours = (now.getTime() - updatedAt.getTime()) / (1000 * 60 * 60);

            const trackingObj = currentPortfolio.performance_tracking as any;
            if (diffHours < 24 && trackingObj && trackingObj.success) {
                setPerformanceResult(trackingObj);
                setPerformanceDialogOpen(true);
                toast.success("Displaying fresh cached performance diagnostics.");
                return;
            }
        }

        setIsTrackingPerformance(true);
        try {
            const assetsInPortfolio = userAssets.filter(a => a.portfolio_id === portfolio_id);
            if (assetsInPortfolio.length === 0) {
                toast.error("The selected portfolio has no assets.");
                return;
            }

            const tickers = assetsInPortfolio.map(a => a.symbol);
            const candidatesData = await getPortfolioCandidates(tickers);
            const sharesMap = new Map(assetsInPortfolio.map(a => [a.symbol.toUpperCase(), a.shares ?? 0]));

            const formattedCandidates = candidatesData.map(c => ({
                symbol: c.symbol,
                total_return: c.total_return,
                beta: c.beta,
                asset_type: c.asset_type,
                dividend_yield: c.dividend_yield
            }));

            const shares = formattedCandidates.map(c => sharesMap.get(c.symbol.toUpperCase()) ?? 0);

            const res = await fetch("/api/portfolio/track-performance", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    candidates: formattedCandidates,
                    shares: shares,
                    benchmark: "^GSPC",
                    timeframe: "1y",
                    risk_free_rate: 0.045,
                    include_chart_data: true,
                    chart_sample_interval: "1d"
                }),
            });

            if (!res.ok) {
                throw new Error(await res.text());
            }

            const data = await res.json();
            if (data.success) {
                setPerformanceResult(data);
                setPerformanceDialogOpen(true);

                try {
                    await savePerformanceResultToPortfolio(portfolio_id, data);
                    await invalidateUserPortfolios();
                    toast.success("Performance diagnostics successfully saved to database!");
                } catch (dbErr: any) {
                    console.error("Failed to save performance data to database:", dbErr);
                }
            } else {
                toast.error(data.error || "Performance tracking failed");
            }
        } catch (err: any) {
            toast.error(err.message || "Failed to track performance");
        } finally {
            setIsTrackingPerformance(false);
        }
    };


    const handleAdd = async (symbolOverride?: string) => {
        const target = (symbolOverride ?? newSymbol).trim().toUpperCase();
        if (!target) return;
        if (watchlist.some(a => a.symbol === target)) {
            toast.error("Asset already in list");
            return;
        }

        startTransition(async () => {
            try {
                await addAsset(target);
                await invalidateWatchlist();
                setNewSymbol("");
                toast.success(`${target} added to watchlist`);
            } catch (error) {
                toast.error("Failed to add asset");
            }
        });
    };

    const handleOpenOptimizer = async () => {
        setDialogOpen(true);
        setOptimizationResult(null);
        if (selectedTickers.length > 0) {
            setCandidatesLoading(true);
            try {
                const c = await getPortfolioCandidates(selectedTickers);
                setCandidates(c);
            } catch {
                toast.error("Failed to load asset data");
            } finally {
                setCandidatesLoading(false);
            }
        } else {
            setCandidates([]);
        }
    };

    return (
        <div className="flex flex-col gap-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="flex flex-col md:flex-row gap-4 items-center justify-between bg-card/20 backdrop-blur-xl border border-border/50 p-6">
                <div>
                    <CardTitle className="text-xl font-black tracking-tighter uppercase italic text-primary">Your Assets</CardTitle>
                    <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider mt-1">Manage holdings and watchlists</p>
                </div>
                <div className="flex flex-wrap gap-3 items-center">
                    <Button
                        onClick={() =>
                            askCopilot(
                                `Audit my portfolio "${currentPortfolio?.name || "current portfolio"}" — evaluate weighted yield, beta, and sector concentration, and propose concrete rebalancing moves.`,
                                { activePortfolioId: portfolio_id || undefined }
                            )
                        }
                        variant="outline"
                        className="rounded-none border-primary/40 bg-primary/5 text-primary hover:bg-primary/15 font-black text-xs uppercase tracking-widest h-8 px-4 gap-2"
                    >
                        <Sparkles className="w-3.5 h-3.5" /> Ask Copilot
                    </Button>
                    <Button
                        onClick={handleTrackPerformance}
                        disabled={isTrackingPerformance || !portfolio_id}
                        variant="outline"
                        className="rounded-none border-primary/30 text-primary hover:bg-primary/5 font-black text-xs uppercase tracking-widest h-8 px-4 gap-2"
                    >
                        {isTrackingPerformance ? (
                            <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Tracking...</>
                        ) : (
                            <><Activity className="w-3.5 h-3.5" /> Track Performance</>
                        )}
                    </Button>

                    <Button
                        onClick={handleSuggestRebuild}
                        disabled={!portfolio_id || isHealthExcellent}
                        variant="outline"
                        className="rounded-none border-amber-500/30 text-amber-400 hover:bg-amber-500/5 font-black text-xs uppercase tracking-widest h-8 px-4 gap-2"
                        title={isHealthExcellent ? "Portfolio health is already excellent (Score >= 85). Rebalancing not required." : "Configure parameters and get AI-driven rebalancing suggestion"}
                    >
                        <Scale className="w-3.5 h-3.5" /> Suggest Rebuild
                    </Button>
                    <Button
                        onClick={() => setManualDialogOpen(true)}
                        disabled={selectedTickers.length === 0}
                        className="rounded-none bg-primary hover:bg-primary/90 text-primary-foreground font-black text-xs uppercase tracking-widest h-8 px-4 gap-2 shadow-sm"
                        title={selectedTickers.length === 0 ? "Select 1 or more tickers from watchlist" : "Create portfolio with selected tickers"}
                    >
                        <FolderPlus className="w-3.5 h-3.5" />
                        Create Portfolio {selectedTickers.length > 0 ? `(${selectedTickers.length})` : ""}
                    </Button>
                    <Button
                        onClick={handleOpenOptimizer}
                        variant="outline"
                        className="rounded-none border-primary/30 text-primary hover:bg-primary/5 font-black text-xs uppercase tracking-widest h-8 px-4 gap-2"
                        title={selectedTickers.length > 0 ? `Run AI Goal Optimizer pre-seeded with ${selectedTickers.length} selected watchlist tickers` : "Run goal-based automated portfolio optimization"}
                    >
                        <Zap className="w-3.5 h-3.5" />
                        AI Goal Optimizer
                    </Button>
                </div>
            </div>
            <div className="flex flex-col lg:flex-row gap-6 items-start">
                <Card className="bg-card/10 backdrop-blur-md rounded-none border-border/50 shadow-2xl overflow-visible w-full lg:w-1/3 relative z-20">
                    <CardHeader className="border-b border-border/50 bg-muted/5 px-4 py-3 space-y-3">
                        <div>
                            <span className="text-xl font-black tracking-tighter uppercase italic text-primary">Watchlist</span>
                            <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider mt-0.5">
                                Add or select assets to build a portfolio
                            </p>
                        </div>
                        <div className="flex gap-2">
                            <TickerCombobox
                                value={newSymbol}
                                onChange={setNewSymbol}
                                onSelect={(sym) => handleAdd(sym)}
                                showLoadButton={false}
                                placeholder="Add ticker (e.g. AAPL, SCHD)..."
                                className="flex-1"
                                inputClassName="h-8 text-xs rounded-none bg-background/50 border-border/50"
                            />
                            <Button
                                size="sm"
                                onClick={() => handleAdd()}
                                disabled={isPending || !newSymbol.trim()}
                                className="h-8 px-3 rounded-none bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs shrink-0"
                            >
                                <Plus className="w-3.5 h-3.5 mr-1" />
                                ADD
                            </Button>
                        </div>
                    </CardHeader>
                    <CardContent className="p-0">
                        <Watchlist
                            selectedSymbols={selectedTickers}
                            onSelectionChange={setSelectedTickers}
                            onCreatePortfolio={() => setManualDialogOpen(true)}
                        />
                    </CardContent>
                </Card>

                <Card className="bg-card/10 backdrop-blur-md rounded-none border-border/50 shadow-2xl overflow-hidden flex-1">
                    <UserPortfolio setPortfolioId={setPortfolio_id} />
                </Card>
            </div>

            {portfolio_id > 0 && (
                <WhatIfSimulator
                    portfolioName={currentPortfolio?.name || ""}
                    assets={userAssets.filter(a => a.portfolio_id === portfolio_id)}
                />
            )}

            {/* Portfolio Optimizer Dialog */}
            <PortfolioOptimizerDialog
                dialogOpen={dialogOpen}
                setDialogOpen={setDialogOpen}
                candidates={candidates}
                portfolio_id={portfolio_id}
                candidatesLoading={candidatesLoading}
                setOptimizationResult={setOptimizationResult}
                optimizationResult={optimizationResult}
                initialIncludeTickers={selectedTickers}
            />

            {/* Performance Tracker Dialog */}
            <PerformanceTrackerDialog
                open={performanceDialogOpen}
                onOpenChange={setPerformanceDialogOpen}
                portfolioId={portfolio_id}
                portfolioName={userPortfolios.find(p => p.id === portfolio_id)?.name || ""}
                initialResult={performanceResult}
                onResultUpdated={(updated) => setPerformanceResult(updated)}
            />

            {/* Suggest Rebuild Dialog */}
            <SuggestRebuildDialog
                open={rebuildDialogOpen}
                onOpenChange={setRebuildDialogOpen}
                portfolioId={portfolio_id}
                portfolioName={userPortfolios.find(p => p.id === portfolio_id)?.name || ""}
            />

            {/* Manual Portfolio Creation Dialog */}
            <ManualPortfolioDialog
                open={manualDialogOpen}
                onOpenChange={setManualDialogOpen}
                selectedSymbols={selectedTickers}
                watchlist={watchlist as any}
                userPortfolios={userPortfolios}
                onPortfolioCreated={async (newId) => {
                    setPortfolio_id(newId);
                    await Promise.all([invalidateUserPortfolios(), invalidateUserAssets()]);
                }}
                onSelectionClear={() => setSelectedTickers([])}
            />
        </div>
    );
};

export default BuildPortfolio;