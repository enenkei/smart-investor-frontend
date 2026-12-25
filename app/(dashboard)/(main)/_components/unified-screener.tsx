"use client";

import * as React from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { Scale, Layers, Coins, LayoutList, Target, TrendingDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  SCREENER_CONFIGS,
  type ScreenerMode,
} from "@/app/(dashboard)/(main)/_components/screener/screener-configs";
import { ScreenerFilterBar } from "@/app/(dashboard)/(main)/_components/screener/screener-filter-bar";
import { ScreenerVisualization } from "@/app/(dashboard)/(main)/_components/screener/screener-visualization";
import { ScreenerIntelTable } from "@/app/(dashboard)/(main)/_components/screener/screener-intel-table";
import { useScreenerDialogStore } from "@/lib/store/use-screener-dialog-store";
import type { SortDirection } from "@/controllers/stock-data-controller";

interface ModeLocalState {
  search: string;
  sector: string;
  page: number;
  filters: Record<string, string>;
  activePresetId: string | null;
  sortBy: string;
  sortDir: SortDirection;
}

function createInitialModeState(
  mode: ScreenerMode,
  urlParams?: URLSearchParams | null
): ModeLocalState {
  const cfg = SCREENER_CONFIGS[mode];
  const filters = { ...cfg.defaultFilters };

  if (urlParams) {
    for (const key of Object.keys(cfg.defaultFilters)) {
      const fromUrl = urlParams.get(`f_${key}`);
      if (fromUrl !== null) {
        filters[key] = fromUrl;
      }
    }
  }

  const rawPage = urlParams ? Number(urlParams.get("page")) : 1;
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const rawSortBy = urlParams?.get("sortBy");
  const sortBy =
    rawSortBy && cfg.sortableColumns[rawSortBy] ? rawSortBy : cfg.defaultSort.sortBy;
  const rawSortDir = urlParams?.get("sortDir");
  const sortDir: SortDirection =
    rawSortDir === "asc" || rawSortDir === "desc" ? rawSortDir : cfg.defaultSort.sortDir;

  return {
    search: urlParams?.get("search") ?? "",
    sector: urlParams?.get("sector") ?? "All",
    page,
    filters,
    activePresetId: urlParams?.get("preset") ?? null,
    sortBy,
    sortDir,
  };
}

export function UnifiedScreener() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const initialMode: ScreenerMode =
    searchParams.get("mode") === "stock" ? "stock" : "etf";

  const [mode, setMode] = React.useState<ScreenerMode>(initialMode);
  const [selectedSymbol, setSelectedSymbol] = React.useState<string | null>(null);
  const [modeStates, setModeStates] = React.useState<Record<ScreenerMode, ModeLocalState>>(() => ({
    etf: createInitialModeState("etf", initialMode === "etf" ? searchParams : null),
    stock: createInitialModeState("stock", initialMode === "stock" ? searchParams : null),
  }));

  const scrollContainerRef = React.useRef<HTMLDivElement>(null);
  const { setWatchlistOpen, openCompare, openOverlap, openSnowball } =
    useScreenerDialogStore();

  const config = SCREENER_CONFIGS[mode];
  const current = modeStates[mode];
  const limit = 10;

  // Sync active mode state to URL query params (shallow replace, no scroll jump)
  React.useEffect(() => {
    const params = new URLSearchParams();
    params.set("mode", mode);
    if (current.search) params.set("search", current.search);
    if (current.sector && current.sector !== "All") params.set("sector", current.sector);
    if (current.page > 1) params.set("page", String(current.page));
    if (current.activePresetId) params.set("preset", current.activePresetId);
    if (current.sortBy !== config.defaultSort.sortBy) params.set("sortBy", current.sortBy);
    if (current.sortDir !== config.defaultSort.sortDir) params.set("sortDir", current.sortDir);

    for (const [k, v] of Object.entries(current.filters)) {
      if (v !== config.defaultFilters[k]) {
        params.set(`f_${k}`, v);
      }
    }

    const nextQuery = params.toString();
    const currentQuery = searchParams.toString();
    if (nextQuery !== currentQuery) {
      router.replace(`${pathname}?${nextQuery}`, { scroll: false });
    }
  }, [mode, current, config, pathname, router, searchParams]);

  const updateCurrent = React.useCallback(
    (updater: (prev: ModeLocalState) => ModeLocalState) => {
      setModeStates((prev) => ({
        ...prev,
        [mode]: updater(prev[mode]),
      }));
    },
    [mode]
  );

  const handleModeSwitch = (nextMode: ScreenerMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    setSelectedSymbol(null);
  };

  // Load sectors for active mode
  const { data: sectors = [] } = useQuery({
    queryKey: ["screener", mode, "sectors"],
    queryFn: () => config.fetchSectors(),
    staleTime: 1000 * 60 * 60,
  });

  // Load paginated screener data + full-dataset aggregates
  const { data: result, isLoading } = useQuery({
    queryKey: [
      "screener",
      mode,
      {
        page: current.page,
        limit,
        search: current.search,
        sector: current.sector,
        filters: current.filters,
        sortBy: current.sortBy,
        sortDir: current.sortDir,
      },
    ],
    queryFn: () =>
      config.fetchData({
        page: current.page,
        limit,
        search: current.search,
        sector: current.sector,
        filters: current.filters,
        sortBy: current.sortBy,
        sortDir: current.sortDir,
      }),
    placeholderData: keepPreviousData,
  });

  const data = result?.items ?? [];
  const totalResults = result?.total ?? 0;
  const totalPages = result?.totalPages ?? 0;

  const handleSelectSymbol = (symbol: string) => {
    const nextSelected = selectedSymbol === symbol ? null : symbol;
    setSelectedSymbol(nextSelected);

    if (nextSelected) {
      setTimeout(() => {
        const element = document.getElementById(`${config.rowIdPrefix}${symbol}`);
        if (element && scrollContainerRef.current) {
          const container = scrollContainerRef.current;
          const elementRect = element.getBoundingClientRect();
          const containerRect = container.getBoundingClientRect();
          const relativeTop = elementRect.top - containerRect.top + container.scrollTop;

          container.scrollTo({
            top: relativeTop - containerRect.height / 2 + elementRect.height / 2,
            behavior: "smooth",
          });
        }
      }, 100);
    }
  };

  return (
    <div className="flex flex-col h-full w-full bg-background overflow-hidden">
      {/* Top Mode Switcher & Watchlist Bar */}
      <div className="flex items-center px-4 bg-muted/10 border-b border-border/50 shrink-0 h-12">
        <div className="flex items-center h-full">
          {(["etf", "stock"] as ScreenerMode[]).map((m) => {
            const cfg = SCREENER_CONFIGS[m];
            const isActive = mode === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => handleModeSwitch(m)}
                className={cn(
                  "h-full px-6 font-bold uppercase text-[10px] tracking-widest border-b-2 transition-all",
                  isActive
                    ? "bg-primary/10 text-primary border-primary"
                    : "text-muted-foreground border-transparent hover:text-foreground"
                )}
              >
                {cfg.tabLabel}
              </button>
            );
          })}
        </div>

        <div className="ml-auto flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setWatchlistOpen(true)}
            className="gap-2 text-[10px] font-black uppercase tracking-widest text-muted-foreground hover:text-primary hover:bg-primary/5"
          >
            <LayoutList className="w-4 h-4" />
            Watchlist
          </Button>
        </div>
      </div>

      {/* Main Scrollable Screener Workspace */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto p-8 space-y-8 custom-scrollbar scroll-smooth"
      >
        {/* Header & Quick Tool Launchers */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          {mode === "stock" ? (
            <div className="flex items-center gap-3">
              <div className="p-2 bg-primary/10 rounded-none border border-primary/20">
                <Target className="w-6 h-6 text-primary" />
              </div>
              <div>
                <h1 className="text-4xl font-black tracking-tighter uppercase italic leading-none">
                  {config.title}
                </h1>
                <p className="text-muted-foreground font-medium text-sm">
                  {config.subtitle} Showing{" "}
                  <span className="text-foreground font-bold">{totalResults}</span> results.
                </p>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <h1 className="text-3xl font-bold tracking-tight">{config.title}</h1>
              <p className="text-muted-foreground">
                {config.subtitle} Showing{" "}
                <span className="text-foreground font-bold">{totalResults}</span> results.
              </p>
            </div>
          )}

          <div className="flex items-center gap-2.5 self-start sm:self-auto flex-wrap">
            <Button
              variant="outline"
              onClick={() => openSnowball()}
              className="flex items-center gap-2 border-emerald-500/40 hover:border-emerald-500/80 bg-emerald-500/5 hover:bg-emerald-500/10 text-emerald-500 font-bold text-xs uppercase tracking-wider h-10 px-3.5 shadow-sm"
            >
              <Coins className="w-4 h-4 text-emerald-500" />
              <span>Dividend Snowball</span>
            </Button>

            {config.showOverlapButton && (
              <Button
                variant="outline"
                onClick={() => openOverlap()}
                className="flex items-center gap-2 border-sky-500/40 hover:border-sky-500/80 bg-sky-500/5 hover:bg-sky-500/10 text-sky-400 font-bold text-xs uppercase tracking-wider h-10 px-3.5 shadow-sm"
              >
                <Layers className="w-4 h-4 text-sky-400" />
                <span>Overlap Auditor</span>
              </Button>
            )}

            <Button
              variant="outline"
              onClick={() => openCompare()}
              className="flex items-center gap-2 border-primary/40 hover:border-primary/80 bg-primary/5 hover:bg-primary/10 text-primary font-bold text-xs uppercase tracking-wider h-10 px-3.5 shadow-sm"
            >
              <Scale className="w-4 h-4 text-primary" />
              <span>Head-to-Head Duel</span>
            </Button>
          </div>
        </div>

        {/* Unified Config-Driven Filter Bar */}
        <ScreenerFilterBar
          config={config}
          filters={current.filters}
          activePresetId={current.activePresetId}
          onFilterChange={(key, value) =>
            updateCurrent((prev) => ({
              ...prev,
              filters: { ...prev.filters, [key]: value },
              activePresetId: null,
              page: 1,
            }))
          }
          onApplyPreset={(presetId, presetFilters) =>
            updateCurrent((prev) => ({
              ...prev,
              filters: { ...config.defaultFilters, ...presetFilters },
              activePresetId: presetId,
              page: 1,
            }))
          }
          onResetFilters={() =>
            updateCurrent((prev) => ({
              ...prev,
              filters: { ...config.defaultFilters },
              activePresetId: null,
              search: "",
              sector: "All",
              page: 1,
            }))
          }
        />

        {/* Unified Visualization Layer */}
        <section className={isLoading ? "opacity-50 pointer-events-none" : ""}>
          <ScreenerVisualization
            mode={mode}
            data={data}
            aggregates={result?.aggregates}
            onSelectSymbol={handleSelectSymbol}
            selectedSymbol={selectedSymbol}
            totalResults={totalResults}
          />
        </section>

        {/* Unified Data Table Section */}
        <section className="py-3 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-black uppercase tracking-widest text-muted-foreground flex items-center gap-2">
              {mode === "stock" ? (
                <TrendingDown className="w-4 h-4 text-emerald-500" />
              ) : (
                <div className="w-2 h-2 rounded-full bg-emerald-500" />
              )}
              {config.gridHeading}
            </h2>

            {mode === "stock" ? (
              <div className="flex items-center gap-2 px-3 py-1 bg-emerald-500/10 border border-emerald-500/20 rounded-sm">
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <span className="text-[9px] font-black uppercase tracking-tighter text-emerald-500">
                  Hunter Priority Target
                </span>
              </div>
            ) : (
              <div className="flex gap-2">
                <div className="text-[10px] text-muted-foreground font-medium flex items-center gap-1">
                  <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Oversold (RSI &lt; 35)
                </div>
                <div className="text-[10px] text-muted-foreground font-medium flex items-center gap-1">
                  <div className="w-1.5 h-1.5 rounded-full bg-rose-500" /> Overbought (RSI &gt; 65)
                </div>
              </div>
            )}
          </div>

          <ScreenerIntelTable
            config={config}
            data={data}
            loading={isLoading}
            selectedSymbol={selectedSymbol}
            onSelectSymbol={handleSelectSymbol}
            search={current.search}
            onSearchChange={(s) =>
              updateCurrent((prev) => ({ ...prev, search: s, page: 1 }))
            }
            sector={current.sector}
            onSectorChange={(s) =>
              updateCurrent((prev) => ({ ...prev, sector: s, page: 1 }))
            }
            sectors={sectors}
            page={current.page}
            totalPages={totalPages}
            onPageChange={(newPage) =>
              updateCurrent((prev) => ({ ...prev, page: newPage }))
            }
            total={totalResults}
            pageSize={limit}
            sortBy={current.sortBy}
            sortDir={current.sortDir}
            onSortChange={(sortBy, sortDir) =>
              updateCurrent((prev) => ({ ...prev, sortBy, sortDir, page: 1 }))
            }
          />
        </section>
      </div>
    </div>
  );
}
