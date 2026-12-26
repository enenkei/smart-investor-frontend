"use client";

import { useState, useEffect, useMemo } from "react";
import { Asset, getUserPortfolioColumns } from "./column";
import { DataTable } from "./data-table";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Trash2, Loader2, Plus, PieChart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    deletePortfolio,
    addHoldingToPortfolio,
    updatePortfolioHolding,
    removeHoldingFromPortfolio,
} from "@/lib/actions/assets";
import { toast } from "sonner";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { CardHeader, CardTitle } from "@/components/ui/card";
import {
    useUserAssetsQuery,
    useUserPortfoliosQuery,
    useInvalidatePortfolioQueries,
} from "@/lib/queries/use-portfolio-queries";
import { TickerCombobox } from "@/components/shared/ticker-combobox";
import { computePortfolioSummary, type PortfolioPositionInput } from "@/lib/finance/portfolio-summary";

const SECTOR_BAR_COLORS = [
    "bg-emerald-500",
    "bg-indigo-500",
    "bg-cyan-500",
    "bg-amber-500",
    "bg-violet-500",
    "bg-rose-500",
    "bg-teal-500",
];

const UserPortfolio = (props: { setPortfolioId: (id: number) => void }) => {
    const { setPortfolioId } = props;
    const [selectedPortfolioId, setSelectedPortfolioId] = useState<string>();
    const { data: userAssets } = useUserAssetsQuery();
    const { data: userPortfolios } = useUserPortfoliosQuery();
    const { invalidatePortfolioData, invalidateWatchlist } = useInvalidatePortfolioQueries();

    // Add holding inline state
    const [showAddHolding, setShowAddHolding] = useState(false);
    const [addSymbol, setAddSymbol] = useState("");
    const [addShares, setAddShares] = useState("10");
    const [addCostBasis, setAddCostBasis] = useState("");
    const [isMutatingHolding, setIsMutatingHolding] = useState(false);

    // Edit holding dialog state
    const [editingAsset, setEditingAsset] = useState<Asset | null>(null);
    const [editShares, setEditShares] = useState("");
    const [editCostBasis, setEditCostBasis] = useState("");

    const [isDeleting, setIsDeleting] = useState(false);
    const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);

    useEffect(() => {
        if (userPortfolios && userPortfolios.length > 0 && !selectedPortfolioId) {
            const firstId = userPortfolios[0].id.toString();
            setSelectedPortfolioId(firstId);
            setPortfolioId(Number(firstId));
        }
    }, [userPortfolios, selectedPortfolioId, setPortfolioId]);

    const assets = useMemo<Asset[]>(() => {
        if (!selectedPortfolioId || !userAssets) return [];
        return userAssets.filter(p => p.portfolio_id === Number(selectedPortfolioId)) as Asset[];
    }, [userAssets, selectedPortfolioId]);

    const handlePortfolioChange = (id: string) => {
        setSelectedPortfolioId(id);
        setPortfolioId(Number(id));
    };

    const handleDeletePortfolio = async () => {
        if (!selectedPortfolioId) return;
        setIsDeleting(true);
        try {
            await deletePortfolio(Number(selectedPortfolioId));
            toast.success("Portfolio deleted successfully");
            await Promise.all([invalidatePortfolioData(), invalidateWatchlist()]);
            setSelectedPortfolioId(undefined);
            setPortfolioId(0);
        } catch (error: any) {
            toast.error("Failed to delete portfolio: " + error.message);
        } finally {
            setIsDeleting(false);
            setConfirmDialogOpen(false);
        }
    };

    const handleAddHolding = async () => {
        if (!selectedPortfolioId || !addSymbol.trim()) return;
        const sharesNum = parseFloat(addShares);
        if (!Number.isFinite(sharesNum) || sharesNum <= 0) {
            toast.error("Please enter a valid positive share count");
            return;
        }
        const costNum = addCostBasis.trim() ? parseFloat(addCostBasis) : null;

        setIsMutatingHolding(true);
        try {
            await addHoldingToPortfolio(Number(selectedPortfolioId), addSymbol, sharesNum, costNum);
            await invalidatePortfolioData();
            toast.success(`Saved ${addSymbol.toUpperCase()} (${sharesNum} shares)`);
            setAddSymbol("");
            setAddShares("10");
            setAddCostBasis("");
            setShowAddHolding(false);
        } catch (err: any) {
            toast.error(err.message || "Failed to add holding");
        } finally {
            setIsMutatingHolding(false);
        }
    };

    const handleOpenEdit = (asset: Asset) => {
        setEditingAsset(asset);
        setEditShares(String(asset.shares ?? 0));
        setEditCostBasis(asset.avg_cost_basis != null ? String(asset.avg_cost_basis) : "");
    };

    const handleSaveEdit = async () => {
        if (!selectedPortfolioId || !editingAsset) return;
        const sharesNum = parseFloat(editShares);
        if (!Number.isFinite(sharesNum) || sharesNum <= 0) {
            toast.error("Shares must be greater than zero");
            return;
        }
        const costNum = editCostBasis.trim() ? parseFloat(editCostBasis) : null;

        setIsMutatingHolding(true);
        try {
            await updatePortfolioHolding(Number(selectedPortfolioId), editingAsset.symbol, sharesNum, costNum);
            await invalidatePortfolioData();
            toast.success(`Updated ${editingAsset.symbol}`);
            setEditingAsset(null);
        } catch (err: any) {
            toast.error(err.message || "Failed to update holding");
        } finally {
            setIsMutatingHolding(false);
        }
    };

    const handleRemoveHolding = async (asset: Asset) => {
        if (!selectedPortfolioId) return;
        setIsMutatingHolding(true);
        try {
            await removeHoldingFromPortfolio(Number(selectedPortfolioId), asset.symbol);
            await invalidatePortfolioData();
            toast.success(`Removed ${asset.symbol} from portfolio`);
        } catch (err: any) {
            toast.error(err.message || "Failed to remove holding");
        } finally {
            setIsMutatingHolding(false);
        }
    };

    const columns = useMemo(
        () =>
            getUserPortfolioColumns({
                onEdit: handleOpenEdit,
                onRemove: handleRemoveHolding,
            }),
        [selectedPortfolioId]
    );

    // Live valuation, P&L & sector allocation computed deterministically from enriched holdings
    const liveSummary = useMemo(() => {
        const positions: PortfolioPositionInput[] = assets.map((a) => ({
            symbol: a.symbol,
            shares: Number(a.shares ?? 0),
            price: a.current_price != null ? Number(a.current_price) : a.prev_close != null ? Number(a.prev_close) : null,
            avgCostBasis: a.avg_cost_basis != null ? Number(a.avg_cost_basis) : null,
            dividendYieldPct: a.dividend_yield != null ? Number(a.dividend_yield) : null,
            beta: a.beta != null ? Number(a.beta) : null,
            sector: a.sector || "Other",
        }));
        return computePortfolioSummary(positions);
    }, [assets]);

    const selectedPortfolio = (userPortfolios ?? []).find(p => p.id === Number(selectedPortfolioId));
    const selectedPortfolioName = selectedPortfolio?.name;

    return (
        <div className="flex flex-col h-full">
            <CardHeader className="border-b border-border/50 bg-muted/5 px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <CardTitle className="text-xl font-black tracking-tighter uppercase italic text-primary">Portfolio Holdings</CardTitle>
                    <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider mt-1">Manage allocations, cost basis &amp; live P&amp;L</p>
                </div>
                <div className="flex items-center gap-2.5 flex-wrap">
                    <div className="w-56">
                        <Select value={selectedPortfolioId} onValueChange={handlePortfolioChange}>
                            <SelectTrigger className="rounded-none bg-background/50 border-border/50 font-bold">
                                <SelectValue placeholder="Select a portfolio" />
                            </SelectTrigger>
                            <SelectContent className="rounded-none border-border/60">
                                {(userPortfolios ?? []).map((p) => (
                                    <SelectItem key={p.id} value={p.id.toString()} className="rounded-none font-mono text-xs">
                                        {p.name}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    {selectedPortfolioId && (
                        <>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setShowAddHolding((prev) => !prev)}
                                className="h-9 px-3 rounded-none border-primary/40 text-primary hover:bg-primary/10 font-bold text-[10px] uppercase tracking-wider gap-1.5"
                            >
                                <Plus className="w-3.5 h-3.5" />
                                Add Holding
                            </Button>
                            <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => setConfirmDialogOpen(true)}
                                className="h-9 w-9 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-none border border-border/50"
                                title="Delete portfolio"
                            >
                                <Trash2 className="h-4 w-4" />
                            </Button>
                        </>
                    )}
                </div>
            </CardHeader>

            {/* Inline Add Holding Bar */}
            {selectedPortfolioId && showAddHolding && (
                <div className="border-b border-border/50 bg-primary/5 px-6 py-3 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                    <div className="sm:col-span-5">
                        <Label className="text-[10px] font-black uppercase tracking-wider text-muted-foreground mb-1 block">
                            Ticker Symbol
                        </Label>
                        <TickerCombobox
                            value={addSymbol}
                            onChange={setAddSymbol}
                            onSelect={(sym) => setAddSymbol(sym)}
                            showLoadButton={false}
                            placeholder="e.g. SCHD, AAPL"
                            inputClassName="h-8 text-xs rounded-none bg-background/80"
                        />
                    </div>
                    <div className="sm:col-span-2">
                        <Label className="text-[10px] font-black uppercase tracking-wider text-muted-foreground mb-1 block">
                            Shares
                        </Label>
                        <Input
                            type="number"
                            min="0.0001"
                            step="any"
                            value={addShares}
                            onChange={(e) => setAddShares(e.target.value)}
                            className="h-8 text-xs font-mono rounded-none bg-background/80"
                        />
                    </div>
                    <div className="sm:col-span-3">
                        <Label className="text-[10px] font-black uppercase tracking-wider text-muted-foreground mb-1 block">
                            Avg Cost (Optional)
                        </Label>
                        <Input
                            type="number"
                            min="0"
                            step="any"
                            placeholder="Auto (Market Price)"
                            value={addCostBasis}
                            onChange={(e) => setAddCostBasis(e.target.value)}
                            className="h-8 text-xs font-mono rounded-none bg-background/80"
                        />
                    </div>
                    <div className="sm:col-span-2 flex gap-1.5">
                        <Button
                            type="button"
                            size="sm"
                            disabled={isMutatingHolding || !addSymbol.trim()}
                            onClick={handleAddHolding}
                            className="h-8 flex-1 rounded-none font-bold text-xs uppercase"
                        >
                            {isMutatingHolding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Save"}
                        </Button>
                    </div>
                </div>
            )}

            {/* Live Valuation, P&L & Sector Allocation Strip */}
            {selectedPortfolio && liveSummary.totalValue > 0 && (
                <div className="border-b border-border/50 bg-background/30 px-6 py-3 space-y-3">
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                        <div className="border border-border/40 bg-card/30 p-2">
                            <span className="text-[9px] font-black uppercase tracking-widest text-muted-foreground block">Market Value</span>
                            <span className="text-sm font-black font-mono text-foreground mt-0.5 block">
                                ${liveSummary.totalValue.toLocaleString()}
                            </span>
                        </div>
                        <div className="border border-border/40 bg-card/30 p-2">
                            <span className="text-[9px] font-black uppercase tracking-widest text-muted-foreground block">Cost Basis</span>
                            <span className="text-sm font-black font-mono text-muted-foreground mt-0.5 block">
                                {liveSummary.totalCostBasis > 0 ? `$${liveSummary.totalCostBasis.toLocaleString()}` : "—"}
                            </span>
                        </div>
                        <div className="border border-border/40 bg-card/30 p-2">
                            <span className="text-[9px] font-black uppercase tracking-widest text-muted-foreground block">Unrealized P&amp;L</span>
                            {liveSummary.unrealizedGainPct != null ? (
                                <span className={`text-sm font-black font-mono mt-0.5 block ${liveSummary.unrealizedGainDollars >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                                    {liveSummary.unrealizedGainDollars >= 0 ? "+" : "-"}${Math.abs(liveSummary.unrealizedGainDollars).toLocaleString()} ({liveSummary.unrealizedGainPct >= 0 ? "+" : ""}{liveSummary.unrealizedGainPct}%)
                                </span>
                            ) : (
                                <span className="text-sm font-mono text-muted-foreground mt-0.5 block">—</span>
                            )}
                        </div>
                        <div className="border border-border/40 bg-card/30 p-2">
                            <span className="text-[9px] font-black uppercase tracking-widest text-muted-foreground block">Weighted Yield / YoC</span>
                            <span className="text-sm font-black font-mono text-emerald-400 mt-0.5 block">
                                {liveSummary.weightedYieldPct.toFixed(2)}%
                                {liveSummary.yieldOnCostPct != null ? ` / ${liveSummary.yieldOnCostPct.toFixed(2)}%` : ""}
                            </span>
                        </div>
                        <div className="border border-border/40 bg-card/30 p-2">
                            <span className="text-[9px] font-black uppercase tracking-widest text-muted-foreground block">Est. Annual Div</span>
                            <span className="text-sm font-black font-mono text-primary mt-0.5 block">
                                ${liveSummary.annualDividendIncome.toLocaleString()}/yr
                            </span>
                        </div>
                    </div>

                    {/* Live Horizontal Sector Allocation Bar */}
                    {liveSummary.sectorWeights.length > 0 && (
                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                                <span className="flex items-center gap-1.5">
                                    <PieChart className="w-3 h-3 text-primary" />
                                    Live Sector Allocation
                                </span>
                                <span>{liveSummary.sectorWeights.length} Sectors</span>
                            </div>
                            <div className="h-2 w-full flex overflow-hidden border border-border/40 bg-muted/20">
                                {liveSummary.sectorWeights.map((s, idx) => (
                                    <div
                                        key={s.sector}
                                        style={{ width: `${s.weightPct}%` }}
                                        className={`${SECTOR_BAR_COLORS[idx % SECTOR_BAR_COLORS.length]} transition-all`}
                                        title={`${s.sector}: ${s.weightPct}% ($${s.value.toLocaleString()})`}
                                    />
                                ))}
                            </div>
                            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-muted-foreground font-mono">
                                {liveSummary.sectorWeights.slice(0, 6).map((s, idx) => (
                                    <span key={s.sector} className="flex items-center gap-1">
                                        <span className={`w-2 h-2 inline-block ${SECTOR_BAR_COLORS[idx % SECTOR_BAR_COLORS.length]}`} />
                                        {s.sector} ({s.weightPct}%)
                                    </span>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* Tracked Performance Diagnostics Banner */}
            {selectedPortfolio && (
                <div className="border-b border-border/50 bg-muted/5 px-6 py-3 flex flex-wrap gap-4 items-center justify-between">
                    {selectedPortfolio.annual_return !== null && selectedPortfolio.annual_return !== undefined ? (
                        <div className="w-full grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-3 text-xs">
                            {selectedPortfolio.rating && (
                                <div className="border border-border/50 bg-card/40 p-2 flex flex-col items-center justify-center">
                                    <span className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Grade</span>
                                    <span className="text-sm font-black text-primary font-mono mt-0.5">{selectedPortfolio.rating}</span>
                                </div>
                            )}
                            <div className="border border-border/50 bg-card/40 p-2 flex flex-col">
                                <span className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Annual Return</span>
                                <span className="text-sm font-black text-emerald-400 font-mono mt-0.5">
                                    +{((selectedPortfolio.annual_return as number) * 100).toFixed(2)}%
                                </span>
                            </div>
                            <div className="border border-border/50 bg-card/40 p-2 flex flex-col">
                                <span className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Volatility</span>
                                <span className="text-sm font-black text-violet-400 font-mono mt-0.5">
                                    {((selectedPortfolio.volatility as number) * 100).toFixed(2)}%
                                </span>
                            </div>
                            <div className="border border-border/50 bg-card/40 p-2 flex flex-col">
                                <span className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Sharpe Ratio</span>
                                <span className="text-sm font-black text-foreground font-mono mt-0.5">
                                    {(selectedPortfolio.sharpe_ratio as number).toFixed(2)}
                                </span>
                            </div>
                            <div className="border border-border/50 bg-card/40 p-2 flex flex-col">
                                <span className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Max Drawdown</span>
                                <span className="text-sm font-black text-rose-400 font-mono mt-0.5">
                                    {((selectedPortfolio.max_drawdown as number) * 100).toFixed(2)}%
                                </span>
                            </div>
                            <div className="border border-border/50 bg-card/40 p-2 flex flex-col">
                                <span className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Empirical Beta</span>
                                <span className="text-sm font-black text-cyan-400 font-mono mt-0.5">
                                    {(selectedPortfolio.empirical_beta as number).toFixed(2)}
                                </span>
                            </div>
                            <div className="border border-border/50 bg-card/40 p-2 flex flex-col">
                                <span className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Diversification</span>
                                <span className="text-sm font-black text-emerald-400 font-mono mt-0.5">
                                    {(selectedPortfolio.diversification as number).toFixed(1)}
                                </span>
                            </div>
                        </div>
                    ) : (
                        <div className="w-full flex items-center justify-between text-[11px] text-muted-foreground py-1">
                            <span className="flex items-center gap-1.5 font-medium">
                                💡 This portfolio has no historical performance diagnostics calculated yet.
                            </span>
                            <span className="text-[10px] font-black uppercase tracking-wider text-primary/70">
                                Click &ldquo;Track Performance&rdquo; above to analyze!
                            </span>
                        </div>
                    )}
                </div>
            )}

            <div className="flex-1 p-0">
                <DataTable columns={columns} data={assets} />
            </div>

            {/* Edit Holding Dialog */}
            <Dialog open={!!editingAsset} onOpenChange={(open) => !open && setEditingAsset(null)}>
                <DialogContent className="rounded-none border-border/60 max-w-md">
                    <DialogHeader>
                        <DialogTitle className="text-lg font-black uppercase tracking-tight text-primary">
                            Edit Holding: {editingAsset?.symbol}
                        </DialogTitle>
                        <DialogDescription className="text-xs">
                            Update share count and average cost basis. Portfolio weights will recalculate automatically.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4 py-2">
                        <div className="space-y-1.5">
                            <Label className="text-[10px] font-black uppercase tracking-wider">Shares Owned</Label>
                            <Input
                                type="number"
                                min="0.0001"
                                step="any"
                                value={editShares}
                                onChange={(e) => setEditShares(e.target.value)}
                                className="rounded-none font-mono"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-[10px] font-black uppercase tracking-wider">Average Cost Basis ($)</Label>
                            <Input
                                type="number"
                                min="0"
                                step="any"
                                value={editCostBasis}
                                onChange={(e) => setEditCostBasis(e.target.value)}
                                placeholder="Optional"
                                className="rounded-none font-mono"
                            />
                        </div>
                    </div>
                    <DialogFooter className="gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setEditingAsset(null)}
                            className="rounded-none text-xs font-bold uppercase"
                            disabled={isMutatingHolding}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            onClick={handleSaveEdit}
                            className="rounded-none text-xs font-bold uppercase"
                            disabled={isMutatingHolding}
                        >
                            {isMutatingHolding ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /> : null}
                            Save Changes
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Delete Portfolio Confirmation Dialog */}
            <Dialog open={confirmDialogOpen} onOpenChange={setConfirmDialogOpen}>
                <DialogContent className="rounded-none border-border/60">
                    <DialogHeader>
                        <DialogTitle className="text-xl font-black uppercase tracking-tighter text-destructive">Confirm Deletion</DialogTitle>
                        <DialogDescription className="text-sm font-medium">
                            Are you sure you want to delete <span className="font-bold text-foreground">&ldquo;{selectedPortfolioName}&rdquo;</span>? This will permanently remove all saved assets and projections for this portfolio.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="gap-2 mt-4">
                        <Button
                            variant="outline"
                            onClick={() => setConfirmDialogOpen(false)}
                            className="rounded-none font-bold uppercase text-[10px] tracking-widest"
                            disabled={isDeleting}
                        >
                            Cancel
                        </Button>
                        <Button
                            variant="destructive"
                            onClick={handleDeletePortfolio}
                            className="rounded-none font-bold uppercase text-[10px] tracking-widest gap-2"
                            disabled={isDeleting}
                        >
                            {isDeleting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                            Delete Portfolio
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
};

export default UserPortfolio;
