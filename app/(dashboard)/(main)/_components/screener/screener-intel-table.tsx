"use client";

import * as React from "react";
import {
  ColumnDef,
  flexRender,
  getCoreRowModel,
  SortingState,
  useReactTable,
} from "@tanstack/react-table";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TablePaginationFooter } from "@/components/ui/table-pagination-footer";
import { cn } from "@/lib/utils";
import { Filter } from "lucide-react";
import { addToWatchlist, type SortDirection } from "@/controllers/stock-data-controller";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import { getIntelTableColumns } from "./intel-table-columns";
import { getSp500IntelTableColumns } from "./sp-500-intel-table-columns";
import { MultiTickerSearch } from "./multi-ticker-search";
import { useScreenerDialogStore } from "@/lib/store/use-screener-dialog-store";
import type { ScreenerModeConfig } from "./screener-configs";

interface ScreenerIntelTableProps {
  config: ScreenerModeConfig;
  data: any[];
  loading?: boolean;
  selectedSymbol: string | null;
  onSelectSymbol: (symbol: string) => void;
  search: string;
  onSearchChange: (value: string) => void;
  sector: string;
  onSectorChange: (value: string) => void;
  sectors: string[];
  page: number;
  totalPages: number;
  onPageChange: (newPage: number) => void;
  total?: number;
  pageSize?: number;
  sortBy?: string;
  sortDir?: SortDirection;
  onSortChange: (sortBy: string, sortDir: SortDirection) => void;
}

export function ScreenerIntelTable({
  config,
  data,
  loading,
  selectedSymbol,
  onSelectSymbol,
  search,
  onSearchChange,
  sector,
  onSectorChange,
  sectors,
  page,
  totalPages,
  onPageChange,
  total,
  pageSize,
  sortBy,
  sortDir,
  onSortChange,
}: ScreenerIntelTableProps) {
  const [flyingItems, setFlyingItems] = React.useState<
    { id: number; x: number; y: number; symbol: string }[]
  >([]);

  const {
    analysis,
    startAnalysis,
    resolveAnalysis,
    closeAnalysis,
    openCompare,
    openOverlap,
    openSnowball,
  } = useScreenerDialogStore();

  const handleAddToWatchlist = React.useCallback(
    async (e: React.MouseEvent, symbol: string) => {
      e.stopPropagation();

      const rect = (e.target as HTMLElement).getBoundingClientRect();
      const newItem = {
        id: Date.now(),
        x: rect.left,
        y: rect.top,
        symbol,
      };
      setFlyingItems((prev) => [...prev, newItem]);

      const res = await addToWatchlist(symbol);
      if (res.success) {
        toast.success(`${symbol} added to watchlist`);
        window.dispatchEvent(new Event("watchlist-updated"));
      } else {
        toast.error(res.error || `Failed to add ${symbol}`);
      }

      setTimeout(() => {
        setFlyingItems((prev) => prev.filter((item) => item.id !== newItem.id));
      }, 1000);
    },
    []
  );

  const handleAnalyze = React.useCallback(
    async (e: React.MouseEvent, row: any) => {
      e.stopPropagation();
      const sym = row[config.symbolField];
      const assetType = config.mode === "etf" ? "ETF" : "STOCK";
      startAnalysis(sym, assetType, row);

      const res = await config.runAnalysis(row);
      if (res.ok) {
        resolveAnalysis(res.data, res.cachedAt ?? null);
      } else {
        closeAnalysis();
        toast.error(res.error || "Analysis failed");
      }
    },
    [config, startAnalysis, resolveAnalysis, closeAnalysis]
  );

  const columns = React.useMemo<ColumnDef<any>[]>(() => {
    const common = {
      onAddToWatchlist: handleAddToWatchlist,
      onAnalyze: handleAnalyze,
      onCompare: (sym: string) => openCompare(sym),
      onSimulateSnowball: (sym: string, yld?: number, cagr?: number) =>
        openSnowball({ ticker: sym, yield: yld, cagr }),
      analyzingSymbol: analysis.analyzingSymbol,
    };

    if (config.mode === "etf") {
      return getIntelTableColumns({
        ...common,
        onAuditOverlap: (sym: string) => openOverlap(sym),
      });
    }
    return getSp500IntelTableColumns(common);
  }, [
    config.mode,
    handleAddToWatchlist,
    handleAnalyze,
    openCompare,
    openOverlap,
    openSnowball,
    analysis.analyzingSymbol,
  ]);

  const sorting: SortingState = React.useMemo(() => {
    if (!sortBy) return [];
    return [{ id: sortBy, desc: sortDir !== "asc" }];
  }, [sortBy, sortDir]);

  const handleSortingChange = React.useCallback(
    (updater: SortingState | ((old: SortingState) => SortingState)) => {
      const next = typeof updater === "function" ? updater(sorting) : updater;
      if (next.length === 0) {
        onSortChange(config.defaultSort.sortBy, config.defaultSort.sortDir);
        return;
      }
      const colId = next[0].id;
      const mapped = config.sortableColumns[colId];
      if (mapped) {
        onSortChange(mapped, next[0].desc ? "desc" : "asc");
      }
    },
    [sorting, config, onSortChange]
  );

  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualSorting: true,
    onSortingChange: handleSortingChange,
    state: { sorting },
  });

  return (
    <div className="space-y-4">
      {/* Search & Sector Toolbar */}
      <div className="flex flex-col md:flex-row gap-4 justify-between items-center bg-card/30 p-4 border border-border/50 backdrop-blur-sm relative z-20">
        <MultiTickerSearch
          value={search}
          onChange={onSearchChange}
          type={config.mode === "etf" ? "ETF" : "STOCK"}
        />
        <div className="flex items-center gap-3 w-full md:w-auto">
          <Filter className="w-3 h-3 text-muted-foreground" />
          <Select value={sector} onValueChange={onSectorChange}>
            <SelectTrigger className="w-full md:w-[220px] bg-background/50 border-none h-9 text-xs">
              <SelectValue placeholder={config.sectorPlaceholder} />
            </SelectTrigger>
            <SelectContent className="max-h-[300px]">
              <SelectItem value="All">{config.sectorPlaceholder}</SelectItem>
              {sectors.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Data Grid */}
      <div className="relative z-0 border border-border/50 bg-card/10 backdrop-blur-sm overflow-hidden rounded-none shadow-xl">
        <div className="overflow-x-auto custom-scrollbar">
          <Table>
            <TableHeader className="bg-muted/30">
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id} className="hover:bg-transparent border-border/50">
                  {headerGroup.headers.map((header) => (
                    <TableHead
                      key={header.id}
                      colSpan={header.colSpan}
                      className={cn(
                        "text-[10px] uppercase font-black tracking-widest py-2 text-muted-foreground border-r border-border/10 last:border-r-0",
                        header.column.parent ? "h-8" : "h-10"
                      )}
                    >
                      <div
                        className={cn(
                          "flex items-center justify-center",
                          !header.column.parent && "h-full"
                        )}
                      >
                        {header.isPlaceholder
                          ? null
                          : flexRender(header.column.columnDef.header, header.getContext())}
                      </div>
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i} className="animate-pulse border-border/10 h-12">
                    <TableCell colSpan={25}>
                      <div className="h-4 bg-muted/20 w-full rounded" />
                    </TableCell>
                  </TableRow>
                ))
              ) : table.getRowModel().rows?.length ? (
                table.getRowModel().rows.map((row) => {
                  const sym = row.original[config.symbolField];
                  const isSelected = selectedSymbol === sym;
                  return (
                    <TableRow
                      key={row.id}
                      id={`${config.rowIdPrefix}${sym}`}
                      data-state={isSelected ? "selected" : ""}
                      className={cn(
                        "cursor-pointer transition-colors border-border/10 h-12 group/row",
                        isSelected
                          ? "bg-primary/5 border-l-2 border-l-primary"
                          : "hover:bg-muted/20"
                      )}
                      onClick={() => onSelectSymbol(sym)}
                    >
                      {row.getVisibleCells().map((cell) => (
                        <TableCell
                          key={cell.id}
                          className="py-0 border-r border-border/5 last:border-r-0 group-hover/row:border-border/10"
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </TableCell>
                      ))}
                    </TableRow>
                  );
                })
              ) : (
                <TableRow>
                  <TableCell
                    colSpan={25}
                    className="h-24 text-center text-muted-foreground text-xs italic"
                  >
                    {config.emptyMessage}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        <TablePaginationFooter
          page={page}
          totalPages={totalPages}
          onPageChange={onPageChange}
          total={total}
          pageSize={pageSize}
          itemName={config.itemName}
          loading={loading}
        />
      </div>

      {/* Flying Watchlist Animation Overlay */}
      <div className="fixed inset-0 pointer-events-none z-[100]">
        <AnimatePresence>
          {flyingItems.map((item) => (
            <motion.div
              key={item.id}
              initial={{ x: item.x, y: item.y, opacity: 1, scale: 1 }}
              animate={{
                x: typeof window !== "undefined" ? window.innerWidth - 100 : 800,
                y: 50,
                opacity: 0,
                scale: 0.5,
              }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.8, ease: "easeInOut" }}
              className="fixed bg-primary text-primary-foreground px-2 py-1 rounded text-[10px] font-black z-[101] shadow-lg"
            >
              {item.symbol}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
