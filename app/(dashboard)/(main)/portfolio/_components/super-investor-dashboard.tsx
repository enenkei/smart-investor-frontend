"use client";

import * as React from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  getInvestorHoldings,
  getSuperInvestorConsensus,
  type SuperInvestorConsensusItem,
} from "@/lib/actions/investors";
import { addToWatchlist } from "@/controllers/stock-data-controller";
import { useCopilotStore } from "@/lib/store/use-copilot-store";
import { AnimatePresence } from "framer-motion";
import {
  Info,
  User,
  Search,
  Layers,
  Copy,
  Plus,
  Sparkles,
  Users,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { format } from "date-fns";
import { toast } from "sonner";
import StrategyCopyDialog from "./strategy-copy-dialog";

interface Investor {
  cik: string;
  display_name: string | null;
  legal_name: string | null;
}

interface Holding {
  ticker: string;
  companyName?: string;
  position_value: number | null;
  percent_of_portfolio: number | null;
  sector: string;
  isNewAddition: boolean;
  changePct?: number | null;
  activityStatus?: "New" | "Increased" | "Trimmed" | "Unchanged";
  report_date?: string | Date;
}

interface SuperInvestorDashboardProps {
  investors: Investor[];
  strategyTickers: Set<string>;
}

export function SuperInvestorDashboard({ investors, strategyTickers }: SuperInvestorDashboardProps) {
  const [selectedCik, setSelectedCik] = React.useState<string>(investors[0]?.cik || "");
  const [holdings, setHoldings] = React.useState<Holding[]>([]);
  const [consensus, setConsensus] = React.useState<SuperInvestorConsensusItem[]>([]);
  const [showConsensus, setShowConsensus] = React.useState(true);
  const [timeHorizon, setTimeHorizon] = React.useState<"all" | "new" | "long-term">("all");
  const [selectedSectors, setSelectedSectors] = React.useState<string[]>([]);
  const [search, setSearch] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [copyDialogOpen, setCopyDialogOpen] = React.useState(false);

  const askCopilot = useCopilotStore((s) => s.askCopilot);

  React.useEffect(() => {
    getSuperInvestorConsensus(8).then(setConsensus).catch(() => {});
  }, []);

  // Auto-select first investor once investors finish hydrating asynchronously
  React.useEffect(() => {
    if (!selectedCik && investors.length > 0) {
      setSelectedCik(investors[0].cik);
    }
  }, [investors, selectedCik]);

  React.useEffect(() => {
    if (selectedCik) {
      setLoading(true);
      setSelectedSectors([]);
      getInvestorHoldings(selectedCik).then((data) => {
        setHoldings(data as any);
        setLoading(false);
      });
    }
  }, [selectedCik]);

  const availableSectors = React.useMemo(() => {
    const set = new Set<string>();
    holdings.forEach((h) => {
      if (h.sector) set.add(h.sector);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [holdings]);

  const latestReportDate = React.useMemo(() => {
    const first = holdings[0]?.report_date;
    if (!first) return null;
    try {
      return format(new Date(first), "MMM d, yyyy");
    } catch {
      return null;
    }
  }, [holdings]);

  const filteredHoldings = React.useMemo(() => {
    return holdings.filter((h) => {
      const q = search.toLowerCase();
      const matchesSearch =
        !q ||
        h.ticker.toLowerCase().includes(q) ||
        (h.companyName?.toLowerCase().includes(q) ?? false);
      const matchesSector = selectedSectors.length === 0 || selectedSectors.includes(h.sector);
      const matchesTime =
        timeHorizon === "all" ||
        (timeHorizon === "new" && h.isNewAddition) ||
        (timeHorizon === "long-term" && !h.isNewAddition);

      return matchesSearch && matchesSector && matchesTime;
    });
  }, [holdings, search, selectedSectors, timeHorizon]);

  const selectedInvestor = investors.find((i) => i.cik === selectedCik);

  const handleQuickAddWatchlist = async (symbol: string) => {
    const res = await addToWatchlist(symbol);
    if (res.success) {
      toast.success(`${symbol} added to Watchlist`);
      window.dispatchEvent(new Event("watchlist-updated"));
    } else {
      toast.error(res.error || `Failed to add ${symbol}`);
    }
  };

  return (
    <div className="flex flex-col gap-5 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* Multi-Investor Consensus Strip */}
      {consensus.length > 0 && (
        <Card className="bg-card/20 backdrop-blur-xl border-border/50 rounded-none">
          <CardHeader className="px-5 py-3 flex flex-row items-center justify-between space-y-0">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-primary" />
              <span className="text-xs font-black uppercase tracking-widest text-foreground">
                Institutional Consensus (Held by 2+ Super Investors)
              </span>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShowConsensus((prev) => !prev)}
              className="h-7 px-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground"
            >
              {showConsensus ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5 mr-1" /> Hide
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5 mr-1" /> Show
                </>
              )}
            </Button>
          </CardHeader>
          {showConsensus && (
            <CardContent className="px-5 pb-4 pt-1 border-t border-border/40">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2">
                {consensus.map((item) => (
                  <div
                    key={item.ticker}
                    className="p-2.5 bg-background/40 border border-border/40 flex flex-col justify-between gap-1.5"
                    title={`Held by: ${item.holders.join(", ")}`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono font-black text-sm text-primary">{item.ticker}</span>
                      <Badge variant="outline" className="text-[9px] font-mono px-1.5 py-0 border-emerald-500/30 text-emerald-400">
                        {item.holderCount} Funds
                      </Badge>
                    </div>
                    <div className="text-[10px] text-muted-foreground truncate">
                      {item.companyName}
                    </div>
                    <div className="flex items-center justify-between pt-1 border-t border-border/20 text-[10px] font-mono">
                      <span className="text-muted-foreground">Avg {item.avgWeightPct.toFixed(1)}%</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleQuickAddWatchlist(item.ticker)}
                          className="p-1 text-muted-foreground hover:text-primary transition-colors"
                          title={`Add ${item.ticker} to Watchlist`}
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            askCopilot(
                              `Analyze ${item.ticker}, which is held by ${item.holderCount} super investors (${item.holders.join(", ")}). Check its valuation, peer medians, and whether it fits my portfolio.`,
                              { activeSymbol: item.ticker }
                            )
                          }
                          className="p-1 text-muted-foreground hover:text-primary transition-colors"
                          title={`Ask Copilot about ${item.ticker}`}
                        >
                          <Sparkles className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          )}
        </Card>
      )}

      <div className="flex flex-col lg:flex-row h-auto lg:h-[calc(100vh-14rem)] gap-6">
        {/* Sidebar Filters */}
        <aside className="w-full lg:w-80 border border-border/50 bg-card/20 backdrop-blur-xl rounded-none p-6 flex flex-col gap-8 overflow-y-auto custom-scrollbar">
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black uppercase tracking-widest text-primary/70">Filters</h3>
              <button
                onClick={() => {
                  setTimeHorizon("all");
                  setSelectedSectors([]);
                  setSearch("");
                }}
                className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground hover:text-primary transition-colors"
              >
                Reset
              </button>
            </div>

            <div className="space-y-3">
              <Label className="text-[10px] font-black uppercase tracking-wider text-muted-foreground/80">Select Investor</Label>
              <Select value={selectedCik} onValueChange={setSelectedCik}>
                <SelectTrigger className="w-full bg-background/50 border-border/50 font-medium text-sm h-10 rounded-none">
                  <SelectValue placeholder="Select investor" />
                </SelectTrigger>
                <SelectContent>
                  {investors.map((i) => (
                    <SelectItem key={i.cik} value={i.cik}>
                      <div className="flex items-center gap-2">
                        <User className="w-4 h-4 text-primary" />
                        {i.display_name || i.legal_name}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-3">
              <Label className="text-[10px] font-black uppercase tracking-wider text-muted-foreground/80">Time Horizon</Label>
              <Tabs value={timeHorizon} onValueChange={(v: any) => setTimeHorizon(v)} className="w-full">
                <TabsList className="grid grid-cols-3 bg-background/50 border border-border/50 rounded-none h-10">
                  <TabsTrigger value="all" className="text-[10px] uppercase font-bold rounded-none">All</TabsTrigger>
                  <TabsTrigger value="new" className="text-[10px] uppercase font-bold rounded-none">New</TabsTrigger>
                  <TabsTrigger value="long-term" className="text-[10px] uppercase font-bold rounded-none">Hold</TabsTrigger>
                </TabsList>
              </Tabs>
            </div>

            <div className="space-y-4">
              <Label className="text-[10px] font-black uppercase tracking-wider text-muted-foreground/80">Filter by Sector</Label>
              <div className="grid grid-cols-1 gap-2 max-h-48 overflow-y-auto pr-2 custom-scrollbar">
                {availableSectors.map((sector) => (
                  <div
                    key={sector}
                    className="flex items-center space-x-2 group cursor-pointer"
                    onClick={() => {
                      setSelectedSectors((prev) =>
                        prev.includes(sector) ? prev.filter((s) => s !== sector) : [...prev, sector]
                      );
                    }}
                  >
                    <Checkbox
                      id={`sector-${sector}`}
                      checked={selectedSectors.includes(sector)}
                      className="border-border/50 data-[state=checked]:bg-primary data-[state=checked]:border-primary"
                    />
                    <label
                      htmlFor={`sector-${sector}`}
                      className="text-xs font-medium text-muted-foreground group-hover:text-foreground cursor-pointer transition-colors"
                    >
                      {sector}
                    </label>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </aside>

        {/* Main Analysis Area */}
        <main className="flex-1 flex flex-col gap-6 overflow-hidden">
          <Card className="bg-card/20 backdrop-blur-xl border-border/50 rounded-none flex-1 flex flex-col overflow-hidden">
            <CardHeader className="border-b border-border/50 bg-background/20 px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
              <div>
                <CardTitle className="text-lg font-bold tracking-tight">
                  {selectedInvestor?.display_name || selectedInvestor?.legal_name} Portfolio
                </CardTitle>
                <div className="flex flex-wrap items-center gap-3 mt-1">
                  <p className="text-xs text-muted-foreground">
                    Latest SEC 13F filing{latestReportDate ? ` · ${latestReportDate}` : ""}
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 rounded-none border-primary/30 text-primary hover:bg-primary/10 font-bold text-[9px] uppercase tracking-widest gap-2"
                    onClick={() => setCopyDialogOpen(true)}
                  >
                    <Copy className="w-3 h-3" />
                    Copy Portfolio
                  </Button>
                </div>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search ticker or company..."
                  className="pl-8 bg-background/50 border-border/50 h-9 rounded-none text-xs"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </CardHeader>
            <CardContent className="p-0 flex-1 overflow-auto custom-scrollbar">
              {loading ? (
                <div className="h-48 flex items-center justify-center">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
                </div>
              ) : (
                <Table>
                  <TableHeader className="bg-muted/30 sticky top-0 z-10">
                    <TableRow className="hover:bg-transparent border-border/50">
                      <TableHead className="text-[10px] font-black uppercase text-muted-foreground">Ticker / Company</TableHead>
                      <TableHead className="text-[10px] font-black uppercase text-muted-foreground">Sector</TableHead>
                      <TableHead className="text-[10px] font-black uppercase text-muted-foreground text-right">Value</TableHead>
                      <TableHead className="text-[10px] font-black uppercase text-muted-foreground text-right">% Port</TableHead>
                      <TableHead className="text-[10px] font-black uppercase text-muted-foreground text-center">Intel</TableHead>
                      <TableHead className="text-[10px] font-black uppercase text-muted-foreground text-center">QoQ Activity</TableHead>
                      <TableHead className="text-[10px] font-black uppercase text-muted-foreground text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    <AnimatePresence mode="popLayout">
                      {filteredHoldings.map((h) => (
                        <TableRow key={h.ticker} className="border-border/50 hover:bg-primary/5 transition-colors group">
                          <TableCell>
                            <div className="flex flex-col">
                              <span className="font-black text-sm group-hover:text-primary transition-colors italic">{h.ticker}</span>
                              {h.companyName && h.companyName !== h.ticker && (
                                <span className="text-[10px] text-muted-foreground truncate max-w-[170px]">
                                  {h.companyName}
                                </span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">{h.sector}</TableCell>
                          <TableCell className="text-xs font-mono text-right">
                            ${h.position_value ? (h.position_value / 1e6).toFixed(1) : "0"}M
                          </TableCell>
                          <TableCell className="text-xs font-mono text-right font-bold text-primary">
                            {h.percent_of_portfolio ? h.percent_of_portfolio.toFixed(2) : "0"}%
                          </TableCell>
                          <TableCell className="text-center">
                            {strategyTickers.has(h.ticker) && (
                              <Badge className="bg-primary/10 text-primary border-primary/20 text-[9px] font-black uppercase tracking-tighter px-2 py-0.5">
                                <Layers className="w-2.5 h-2.5 mr-1" />
                                Overlap
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-center">
                            {h.activityStatus === "New" || h.isNewAddition ? (
                              <Badge variant="outline" className="text-[9px] font-black uppercase border-emerald-500/30 text-emerald-400 bg-emerald-500/10 px-2 py-0.5">
                                New
                              </Badge>
                            ) : h.activityStatus === "Increased" && h.changePct != null ? (
                              <Badge variant="outline" className="text-[9px] font-mono font-bold border-emerald-500/30 text-emerald-400 bg-emerald-500/5 px-2 py-0.5">
                                +{h.changePct.toFixed(1)}%
                              </Badge>
                            ) : h.activityStatus === "Trimmed" && h.changePct != null ? (
                              <Badge variant="outline" className="text-[9px] font-mono font-bold border-rose-500/30 text-rose-400 bg-rose-500/5 px-2 py-0.5">
                                {h.changePct.toFixed(1)}%
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-[9px] font-black uppercase border-blue-500/20 text-blue-400 bg-blue-500/5 px-2 py-0.5">
                                Hold
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => handleQuickAddWatchlist(h.ticker)}
                                className="h-7 w-7 text-muted-foreground hover:text-primary"
                                title={`Add ${h.ticker} to Watchlist`}
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() =>
                                  askCopilot(
                                    `Analyze ${h.ticker} (${h.companyName || h.ticker}), which represents ${h.percent_of_portfolio?.toFixed(2) ?? 0}% of ${selectedInvestor?.display_name || selectedInvestor?.legal_name}'s 13F portfolio. Evaluate its valuation, peer medians, and risks.`,
                                    { activeSymbol: h.ticker }
                                  )
                                }
                                className="h-7 w-7 text-muted-foreground hover:text-primary"
                                title={`Ask Copilot about ${h.ticker}`}
                              >
                                <Sparkles className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </AnimatePresence>
                  </TableBody>
                </Table>
              )}
              {!loading && filteredHoldings.length === 0 && (
                <div className="p-8 text-center text-muted-foreground">
                  <Info className="w-8 h-8 mx-auto mb-2 opacity-20" />
                  <p className="text-sm italic">No holdings found matching the criteria.</p>
                </div>
              )}
            </CardContent>
          </Card>
        </main>
      </div>

      <StrategyCopyDialog
        isOpen={copyDialogOpen}
        onOpenChange={setCopyDialogOpen}
        strategyName={`${selectedInvestor?.display_name || selectedInvestor?.legal_name} 13F Copy`}
        tickers={holdings.slice(0, 15).map((h) => h.ticker)}
      />
    </div>
  );
}
