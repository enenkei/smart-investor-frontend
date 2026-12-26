"use client";

import { ColumnDef } from "@tanstack/react-table";
import { format } from "date-fns";
import { ArrowUpRight, ArrowDownRight, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export type Asset = {
    symbol: string;
    shares: number | null;
    avg_cost_basis: number | null;
    weight: number | null;
    owner_id: number;
    portfolio_id: number;
    owner_name: string | null;
    updated_at: Date;
    current_price?: number | null;
    prev_close?: number | null;
    one_day_change?: number | null;
    price_history?: any[] | null;
    sector?: string | null;
    dividend_yield?: number | null;
    beta?: number | null;
};

const Sparkline = ({ data }: { data: any }) => {
    if (!data || !Array.isArray(data) || data.length === 0) {
        return <div className="text-muted-foreground/30 text-xs font-mono font-medium">-</div>;
    }

    const sortedData = [...data].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    const prices = sortedData.map(d => Number(d.price)).filter(p => !isNaN(p));

    if (prices.length < 2) {
        return <div className="text-muted-foreground/30 text-xs font-mono font-medium">-</div>;
    }

    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const range = max - min === 0 ? 1 : max - min;

    const width = 90;
    const height = 24;
    const padding = 2;

    const points = prices.map((price, index) => {
        const x = (index / (prices.length - 1)) * (width - 2 * padding) + padding;
        const y = height - ((price - min) / range) * (height - 2 * padding) - padding;
        return { x, y };
    });

    const pathD = points.reduce((acc, p, index) => {
        return index === 0 ? `M ${p.x} ${p.y}` : `${acc} L ${p.x} ${p.y}`;
    }, "");

    const areaD = `${pathD} L ${points[points.length - 1].x} ${height} L ${points[0].x} ${height} Z`;

    const isPositive = prices[prices.length - 1] >= prices[0];
    const strokeColor = isPositive ? "#34d399" : "#f87171";
    const fillId = `sparkline-grad-${Math.random().toString(36).slice(2, 9)}`;

    return (
        <svg width={width} height={height} className="overflow-visible inline-block">
            <defs>
                <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={strokeColor} stopOpacity="0.2" />
                    <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
                </linearGradient>
            </defs>
            <path d={areaD} fill={`url(#${fillId})`} />
            <path d={pathD} fill="none" stroke={strokeColor} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
};

interface PortfolioColumnActions {
    onEdit?: (asset: Asset) => void;
    onRemove?: (asset: Asset) => void;
}

const fmtCurrency = (val: number) =>
    new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(val);

export function getUserPortfolioColumns({ onEdit, onRemove }: PortfolioColumnActions = {}): ColumnDef<Asset>[] {
    const baseCols: ColumnDef<Asset>[] = [
        {
            accessorKey: "symbol",
            header: "Symbol",
            cell: ({ row }) => (
                <div className="flex flex-col">
                    <span className="font-bold text-foreground font-mono">{row.getValue("symbol")}</span>
                    {row.original.sector && (
                        <span className="text-[9px] text-muted-foreground uppercase truncate max-w-[110px]">
                            {row.original.sector}
                        </span>
                    )}
                </div>
            ),
        },
        {
            accessorKey: "shares",
            header: "Shares",
            cell: ({ row }) => {
                const val = row.getValue("shares") as number | null;
                if (val === null) return <span className="font-mono text-muted-foreground/50">-</span>;
                return <span className="font-mono font-medium">{val}</span>;
            },
        },
        {
            accessorKey: "avg_cost_basis",
            header: () => <div className="text-right">Avg Cost</div>,
            cell: ({ row }) => {
                const val = row.getValue("avg_cost_basis") as number | null;
                if (val === null) return <div className="text-right font-mono text-muted-foreground/50">-</div>;
                return <div className="text-right font-mono font-medium">{fmtCurrency(val)}</div>;
            },
        },
        {
            accessorKey: "current_price",
            header: () => <div className="text-right">Price</div>,
            cell: ({ row }) => {
                const current = row.original.current_price;
                const prev = row.original.prev_close;
                if (current === undefined || current === null) {
                    return <div className="text-right font-mono text-muted-foreground/50">-</div>;
                }
                return (
                    <div className="text-right flex flex-col justify-center leading-tight">
                        <span className="font-bold font-mono text-xs text-foreground">{fmtCurrency(Number(current))}</span>
                        {prev !== null && prev !== undefined && (
                            <span className="text-[10px] text-muted-foreground font-mono">
                                prev: {fmtCurrency(Number(prev))}
                            </span>
                        )}
                    </div>
                );
            },
        },
        {
            id: "unrealized_pnl",
            header: () => <div className="text-right">Unrealized P&amp;L</div>,
            cell: ({ row }) => {
                const shares = Number(row.original.shares ?? 0);
                const cost = row.original.avg_cost_basis;
                const price = row.original.current_price;
                if (!shares || !cost || cost <= 0 || price == null) {
                    return <div className="text-right font-mono text-muted-foreground/50">-</div>;
                }
                const gainDollars = (price - cost) * shares;
                const gainPct = ((price - cost) / cost) * 100;
                const isPos = gainDollars >= 0;
                return (
                    <div className={`text-right font-mono leading-tight ${isPos ? "text-emerald-400" : "text-rose-400"}`}>
                        <div className="text-xs font-bold">
                            {isPos ? "+" : ""}{fmtCurrency(gainDollars)}
                        </div>
                        <div className="text-[10px]">
                            {isPos ? "+" : ""}{gainPct.toFixed(1)}%
                        </div>
                    </div>
                );
            },
        },
        {
            accessorKey: "one_day_change",
            header: () => <div className="text-right">24h</div>,
            cell: ({ row }) => {
                const change = row.original.one_day_change;
                if (change === undefined || change === null) {
                    return <div className="text-right font-mono text-muted-foreground/50">-</div>;
                }
                const changeVal = Number(change);
                const isPositive = changeVal >= 0;
                return (
                    <div className={`text-right flex items-center justify-end font-mono font-black text-xs gap-0.5 ${isPositive ? "text-emerald-400" : "text-rose-400"}`}>
                        {isPositive ? (
                            <ArrowUpRight className="h-3.5 w-3.5 stroke-[2.5]" />
                        ) : (
                            <ArrowDownRight className="h-3.5 w-3.5 stroke-[2.5]" />
                        )}
                        <span>{isPositive ? "+" : ""}{changeVal.toFixed(2)}%</span>
                    </div>
                );
            },
        },
        {
            accessorKey: "price_history",
            header: () => <div className="text-center">Trend (2Y)</div>,
            cell: ({ row }) => (
                <div className="flex items-center justify-center">
                    <Sparkline data={row.original.price_history} />
                </div>
            ),
        },
        {
            accessorKey: "weight",
            header: "Weight",
            cell: ({ row }) => {
                const val = row.getValue("weight") as number | null;
                if (val === null) return <span className="font-mono text-muted-foreground/50">-</span>;
                return <span className="font-mono font-bold text-primary text-right">{(val * 100).toFixed(2)}%</span>;
            },
        },
        {
            accessorKey: "updated_at",
            header: "Updated",
            cell: ({ row }) => {
                const val = row.getValue("updated_at") as Date | null;
                if (val === null) return <span className="font-mono text-muted-foreground/50">-</span>;
                return <span className="font-mono text-xs text-muted-foreground">{format(new Date(val), "yyyy/MM/dd")}</span>;
            },
        },
    ];

    if (onEdit || onRemove) {
        baseCols.push({
            id: "actions",
            header: "",
            cell: ({ row }) => (
                <div className="flex items-center justify-end gap-1">
                    {onEdit && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => onEdit(row.original)}
                            className="h-7 w-7 text-muted-foreground hover:text-primary hover:bg-primary/10 rounded-none"
                            title={`Edit ${row.original.symbol}`}
                        >
                            <Pencil className="w-3.5 h-3.5" />
                        </Button>
                    )}
                    {onRemove && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => onRemove(row.original)}
                            className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-none"
                            title={`Remove ${row.original.symbol}`}
                        >
                            <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                    )}
                </div>
            ),
        });
    }

    return baseCols;
}

export const columns: ColumnDef<Asset>[] = getUserPortfolioColumns();
