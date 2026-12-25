import type * as React from "react";
import {
  Sparkles,
  Coins,
  TrendingDown,
  Layers,
  Zap,
  Flame,
  ShieldAlert,
} from "lucide-react";
import {
  getETFs,
  getETFSectors,
  getStocks,
  getStocksSectors,
  type EtfSortField,
  type StockSortField,
  type SortDirection,
  type EtfScreenerAggregates,
  type StockScreenerAggregates,
} from "@/controllers/stock-data-controller";
import {
  analyzeSelectedEtf,
  analyzeSelectedStock,
  type EtfDetail,
  type StockDetail,
} from "@/controllers/ai-controller";

export type ScreenerMode = "etf" | "stock";

export interface FilterOption {
  value: string;
  label: string;
}

export interface FilterFieldConfig {
  key: string;
  label: string;
  placeholder: string;
  defaultValue: string;
  options: FilterOption[];
}

export interface FilterGroupConfig {
  id: string;
  title: string;
  accentClass: string;
  fields: FilterFieldConfig[];
}

export interface ScreenerPresetConfig {
  id: string;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  filters: Record<string, string>;
}

export interface ScreenerFetchParams {
  page: number;
  limit: number;
  search: string;
  sector: string;
  filters: Record<string, string>;
  sortBy?: string;
  sortDir?: SortDirection;
}

export interface ScreenerFetchResult {
  items: any[];
  total: number;
  totalPages: number;
  aggregates?: EtfScreenerAggregates | StockScreenerAggregates;
}

export interface ScreenerModeConfig {
  mode: ScreenerMode;
  tabLabel: string;
  title: string;
  subtitle: string;
  itemName: string;
  filterButtonLabel: string;
  sectorPlaceholder: string;
  emptyMessage: string;
  gridHeading: string;
  showOverlapButton: boolean;
  symbolField: "symbol" | "ticker";
  rowIdPrefix: string;
  defaultFilters: Record<string, string>;
  filterGroups: FilterGroupConfig[];
  presets: ScreenerPresetConfig[];
  sortableColumns: Record<string, string>;
  defaultSort: { sortBy: string; sortDir: SortDirection };
  fetchSectors: () => Promise<string[]>;
  fetchData: (params: ScreenerFetchParams) => Promise<ScreenerFetchResult>;
  runAnalysis: (row: any, options?: { forceRefresh?: boolean }) => Promise<any>;
}

export const DEFAULT_ETF_FILTERS: Record<string, string> = {
  maxExpense: "any",
  isLeveraged: "any",
  isInverse: "any",
  minYield: "any",
  dividendRating: "All",
  rsiMode: "any",
  beta: "any",
  volatilityRating: "All",
  minAssets: "any",
  expensesRating: "All",
  liquidityRating: "All",
};

export const DEFAULT_STOCK_FILTERS: Record<string, string> = {
  maxPe: "any",
  minFcfYield: "any",
  maxDe: "any",
  minYield: "any",
  minCagr: "any",
  maxPayout: "any",
  rsiMode: "any",
  beta: "any",
  minQuality: "50",
  minMargin: "any",
};

const ETF_CONFIG: ScreenerModeConfig = {
  mode: "etf",
  tabLabel: "ETFs",
  title: "ETF Screener",
  subtitle: "Discover high-yield, oversold ETFs with tax-efficient structures.",
  itemName: "ETFs",
  filterButtonLabel: "ETF Filters",
  sectorPlaceholder: "All Sectors & Categories",
  emptyMessage: "No ETFs found matching your criteria.",
  gridHeading: 'The "Intel" Data Grid',
  showOverlapButton: true,
  symbolField: "symbol",
  rowIdPrefix: "etf-row-",
  defaultFilters: DEFAULT_ETF_FILTERS,
  sortableColumns: {
    symbol: "symbol",
    etf_name: "etf_name",
    total_assets: "total_assets",
    expense_ratio: "expense_ratio",
    annual_dividend_yield_pct: "annual_dividend_yield_pct",
    previous_closing_price: "previous_closing_price",
    ytd_price_change: "ytd_price_change",
    one_year_perf: "one_year_perf",
    rsi: "rsi",
    beta: "beta",
    pe_ratio: "pe_ratio",
  },
  defaultSort: { sortBy: "total_assets", sortDir: "desc" },
  presets: [
    {
      id: "low_cost_core",
      label: "Low-Cost Core",
      description: "Expense < 0.15%, Assets > $1B, Non-leveraged",
      icon: Sparkles,
      filters: {
        maxExpense: "0.20",
        minAssets: "1000000000",
        isLeveraged: "false",
        isInverse: "false",
      },
    },
    {
      id: "high_yield_income",
      label: "High Yield",
      description: "Yield > 3.5%, Dividend Rating A or B",
      icon: Coins,
      filters: {
        minYield: "3.5",
        isLeveraged: "false",
        dividendRating: "A",
      },
    },
    {
      id: "oversold_dip",
      label: "Oversold Dip",
      description: "RSI < 35, Non-leveraged",
      icon: TrendingDown,
      filters: {
        rsiMode: "oversold",
        isLeveraged: "false",
      },
    },
    {
      id: "mega_cap_liquids",
      label: "Mega-Cap Giants",
      description: "Assets > $10B, Expense < 0.30%",
      icon: Layers,
      filters: {
        minAssets: "10000000000",
        maxExpense: "0.30",
        isLeveraged: "false",
      },
    },
    {
      id: "leveraged_trading",
      label: "Leveraged & Trading",
      description: "Leveraged or Inverse tactical instruments",
      icon: Zap,
      filters: {
        isLeveraged: "true",
      },
    },
  ],
  filterGroups: [
    {
      id: "cost_structure",
      title: "Cost & Structure",
      accentClass: "text-indigo-400",
      fields: [
        {
          key: "maxExpense",
          label: "Expense Ratio:",
          placeholder: "Any",
          defaultValue: "any",
          options: [
            { value: "any", label: "Any Expense" },
            { value: "0.10", label: "< 0.10% (Ultra Low)" },
            { value: "0.20", label: "< 0.20% (Low)" },
            { value: "0.50", label: "< 0.50% (Standard)" },
            { value: "0.75", label: "< 0.75%" },
            { value: "1.00", label: "< 1.00%" },
          ],
        },
        {
          key: "isLeveraged",
          label: "Leveraged:",
          placeholder: "Any",
          defaultValue: "any",
          options: [
            { value: "any", label: "Any" },
            { value: "false", label: "Non-Leveraged" },
            { value: "true", label: "Leveraged (2x/3x)" },
          ],
        },
        {
          key: "isInverse",
          label: "Inverse:",
          placeholder: "Any",
          defaultValue: "any",
          options: [
            { value: "any", label: "Any" },
            { value: "false", label: "Regular (Long)" },
            { value: "true", label: "Inverse (Short)" },
          ],
        },
      ],
    },
    {
      id: "dividends_income",
      title: "Dividends & Income",
      accentClass: "text-emerald-400",
      fields: [
        {
          key: "minYield",
          label: "Annual Yield:",
          placeholder: "Any",
          defaultValue: "any",
          options: [
            { value: "any", label: "Any Yield" },
            { value: "1", label: "> 1%" },
            { value: "2", label: "> 2%" },
            { value: "3", label: "> 3%" },
            { value: "4", label: "> 4%" },
            { value: "5", label: "> 5% (High Yield)" },
          ],
        },
        {
          key: "dividendRating",
          label: "Div Rating:",
          placeholder: "All",
          defaultValue: "All",
          options: [
            { value: "All", label: "All Ratings" },
            { value: "A", label: "A (Top)" },
            { value: "B", label: "B (Above Avg)" },
            { value: "C", label: "C (Average)" },
            { value: "D", label: "D (Low)" },
          ],
        },
      ],
    },
    {
      id: "technical_risk",
      title: "Technical & Risk",
      accentClass: "text-amber-400",
      fields: [
        {
          key: "rsiMode",
          label: "RSI (14D):",
          placeholder: "Any",
          defaultValue: "any",
          options: [
            { value: "any", label: "Any RSI" },
            { value: "oversold", label: "Oversold (< 35)" },
            { value: "neutral", label: "Neutral (35 - 65)" },
            { value: "overbought", label: "Overbought (> 65)" },
          ],
        },
        {
          key: "beta",
          label: "Beta / Risk:",
          placeholder: "Any",
          defaultValue: "any",
          options: [
            { value: "any", label: "Any Beta" },
            { value: "low", label: "Low Beta (< 0.8)" },
            { value: "moderate", label: "Market (0.8 - 1.2)" },
            { value: "high", label: "High Beta (> 1.2)" },
          ],
        },
        {
          key: "volatilityRating",
          label: "Vol Rating:",
          placeholder: "All",
          defaultValue: "All",
          options: [
            { value: "All", label: "All Ratings" },
            { value: "A", label: "A (Lowest Risk)" },
            { value: "B", label: "B (Moderate)" },
            { value: "C", label: "C (High)" },
            { value: "D", label: "D (Highest)" },
          ],
        },
      ],
    },
    {
      id: "liquidity_size",
      title: "Liquidity & Size",
      accentClass: "text-primary",
      fields: [
        {
          key: "minAssets",
          label: "Total Assets:",
          placeholder: "Any",
          defaultValue: "any",
          options: [
            { value: "any", label: "Any Size" },
            { value: "100000000", label: "> $100M" },
            { value: "500000000", label: "> $500M" },
            { value: "1000000000", label: "> $1B (Liquid)" },
            { value: "5000000000", label: "> $5B (Large)" },
            { value: "10000000000", label: "> $10B (Mega)" },
          ],
        },
        {
          key: "expensesRating",
          label: "Expenses Rtg:",
          placeholder: "All",
          defaultValue: "All",
          options: [
            { value: "All", label: "All Ratings" },
            { value: "A", label: "A (Cheapest)" },
            { value: "B", label: "B (Low Fee)" },
            { value: "C", label: "C (Average)" },
            { value: "D", label: "D (Expensive)" },
          ],
        },
        {
          key: "liquidityRating",
          label: "Liquidity Rtg:",
          placeholder: "All",
          defaultValue: "All",
          options: [
            { value: "All", label: "All Ratings" },
            { value: "A", label: "A (Most Liquid)" },
            { value: "B", label: "B" },
            { value: "C", label: "C" },
            { value: "D", label: "D" },
          ],
        },
      ],
    },
  ],
  fetchSectors: () => getETFSectors(),
  fetchData: async ({ page, limit, search, sector, filters, sortBy, sortDir }) => {
    const res = await getETFs({
      page,
      limit,
      search,
      sector,
      maxExpense: filters.maxExpense !== "any" ? Number(filters.maxExpense) : undefined,
      isLeveraged: filters.isLeveraged !== "any" ? filters.isLeveraged === "true" : undefined,
      isInverse: filters.isInverse !== "any" ? filters.isInverse === "true" : undefined,
      minYield: filters.minYield !== "any" ? Number(filters.minYield) : undefined,
      dividendRating: filters.dividendRating !== "All" ? filters.dividendRating : undefined,
      rsiMode: filters.rsiMode !== "any" ? filters.rsiMode : undefined,
      beta: filters.beta !== "any" ? filters.beta : undefined,
      volatilityRating: filters.volatilityRating !== "All" ? filters.volatilityRating : undefined,
      minAssets: filters.minAssets !== "any" ? Number(filters.minAssets) : undefined,
      expensesRating: filters.expensesRating !== "All" ? filters.expensesRating : undefined,
      liquidityRating: filters.liquidityRating !== "All" ? filters.liquidityRating : undefined,
      sortBy: sortBy as EtfSortField | undefined,
      sortDir,
      includeAggregates: true,
    });
    return {
      items: res.etfs,
      total: res.total,
      totalPages: res.totalPages,
      aggregates: res.aggregates,
    };
  },
  runAnalysis: (row, options) => {
    const etfData: EtfDetail = {
      symbol: row.symbol,
      name: row.etf_name || "",
      assetClass: row.asset_class || "",
      category: row.etf_database_category || row.category || row.sector || "",
      price: row.previous_closing_price ? Number(row.previous_closing_price) : null,
      oneDayChange: row.one_day_change ? Number(row.one_day_change) : null,
      oneMonthPerf: row.one_month_perf ? Number(row.one_month_perf) : null,
      ytdPriceChange: row.ytd_price_change ? Number(row.ytd_price_change) : null,
      oneYearPerf: row.one_year_perf ? Number(row.one_year_perf) : null,
      threeYearPerf: row.three_year_perf ? Number(row.three_year_perf) : null,
      fiveYearPerf: row.five_year_perf ? Number(row.five_year_perf) : null,
      expenseRatio: row.expense_ratio ? Number(row.expense_ratio) : null,
      taxForm: row.tax_form || "",
      divYield: row.annual_dividend_yield_pct ? Number(row.annual_dividend_yield_pct) : null,
      peRatio: row.pe_ratio ? Number(row.pe_ratio) : null,
      totalAssets: row.total_assets ? Number(row.total_assets) : null,
      avgVolume: row.avg_daily_volume ? Number(row.avg_daily_volume) : null,
      numOfHoldings: row.num_of_holdings ? Number(row.num_of_holdings) : null,
      pctInTop10: row.pct_in_top_10 ? Number(row.pct_in_top_10) : null,
      rsi: row.rsi ? Number(row.rsi) : null,
      beta: row.beta ? Number(row.beta) : null,
      expensesRating: row.expenses_rating || null,
      dividendRating: row.dividend_rating || null,
      volatilityRating: row.volatility_rating || null,
      liquidityRating: row.liquidity_rating || null,
      isLeveraged: row.is_leveraged || false,
      isInverse: row.is_inverse || false,
    };
    return analyzeSelectedEtf(etfData, options);
  },
};

const STOCK_CONFIG: ScreenerModeConfig = {
  mode: "stock",
  tabLabel: "NASDAQ & NYSE",
  title: "The Hunter Screener",
  subtitle: "Identifying high-quality value plays with technical momentum confirmation.",
  itemName: "Stocks",
  filterButtonLabel: "Screener Filters",
  sectorPlaceholder: "All Sectors",
  emptyMessage: "No stocks found matching your criteria.",
  gridHeading: "The Intelligence Grid",
  showOverlapButton: false,
  symbolField: "ticker",
  rowIdPrefix: "stock-row-",
  defaultFilters: DEFAULT_STOCK_FILTERS,
  sortableColumns: {
    ticker: "ticker",
    name: "name",
    quality_score: "quality_score",
    adaptive_total_score: "adaptive_total_score",
    current_price: "current_price",
    pe_ratio: "pe_ratio",
    fcf_yield: "fcf_yield",
    dividend_yield: "dividend_yield",
    dividend_cagr_5y: "dividend_cagr_5y",
    payout_ratio: "payout_ratio",
    de_ratio: "de_ratio",
    rsi: "rsi",
    beta: "beta",
    total_return: "total_return",
    market_cap: "market_cap",
  },
  defaultSort: { sortBy: "quality_score", sortDir: "desc" },
  presets: [
    {
      id: "hunter_priority",
      label: "Hunter Priority",
      description: "Quality >75, Oversold (RSI <35), P/E <30, Yield >1.5%",
      icon: Flame,
      filters: {
        minQuality: "75",
        rsiMode: "oversold",
        maxPe: "30",
        minYield: "0.01",
      },
    },
    {
      id: "value_compounder",
      label: "Value Compounder",
      description: "P/E <25, Div Growth >8%, Payout <60%, Quality >70",
      icon: Sparkles,
      filters: {
        maxPe: "25",
        minYield: "0.02",
        minCagr: "0.08",
        maxPayout: "60",
        minQuality: "70",
      },
    },
    {
      id: "deep_value",
      label: "Deep Value",
      description: "P/E <15, FCF Yield >5%, Quality >50",
      icon: Coins,
      filters: {
        maxPe: "15",
        minFcfYield: "0.05",
        minQuality: "50",
      },
    },
    {
      id: "oversold_bounce",
      label: "Oversold Bounce",
      description: "RSI <35 with strong Quality Score >70",
      icon: TrendingDown,
      filters: {
        rsiMode: "oversold",
        minQuality: "70",
      },
    },
    {
      id: "cash_cow",
      label: "Cash Cow",
      description: "FCF Yield >8%, Margin >20%, D/E <1.0",
      icon: ShieldAlert,
      filters: {
        minFcfYield: "0.08",
        minMargin: "0.20",
        maxDe: "1.0",
        minQuality: "60",
      },
    },
  ],
  filterGroups: [
    {
      id: "valuation",
      title: "Valuation",
      accentClass: "text-indigo-400",
      fields: [
        {
          key: "maxPe",
          label: "P/E Ratio:",
          placeholder: "Any",
          defaultValue: "any",
          options: [
            { value: "any", label: "Any P/E" },
            { value: "15", label: "< 15 (Value)" },
            { value: "20", label: "< 20 (Modest)" },
            { value: "25", label: "< 25 (Reasonable)" },
            { value: "35", label: "< 35 (Growth)" },
            { value: "50", label: "< 50 (High)" },
          ],
        },
        {
          key: "minFcfYield",
          label: "FCF Yield:",
          placeholder: "Any",
          defaultValue: "any",
          options: [
            { value: "any", label: "Any" },
            { value: "0", label: "> 0% (Positive)" },
            { value: "0.03", label: "> 3%" },
            { value: "0.05", label: "> 5% (Strong)" },
            { value: "0.08", label: "> 8% (High)" },
            { value: "0.10", label: "> 10% (Elite)" },
          ],
        },
        {
          key: "maxDe",
          label: "Debt / Equity:",
          placeholder: "Any",
          defaultValue: "any",
          options: [
            { value: "any", label: "Any" },
            { value: "0.5", label: "< 0.5 (Very Low)" },
            { value: "1.0", label: "< 1.0 (Healthy)" },
            { value: "2.0", label: "< 2.0 (Moderate)" },
          ],
        },
      ],
    },
    {
      id: "dividends_growth",
      title: "Dividends & Growth",
      accentClass: "text-emerald-400",
      fields: [
        {
          key: "minYield",
          label: "Div Yield:",
          placeholder: "Any",
          defaultValue: "any",
          options: [
            { value: "any", label: "Any" },
            { value: "0.01", label: "> 1%" },
            { value: "0.02", label: "> 2%" },
            { value: "0.03", label: "> 3%" },
            { value: "0.04", label: "> 4%" },
            { value: "0.05", label: "> 5% (High Yield)" },
          ],
        },
        {
          key: "minCagr",
          label: "5Y CAGR:",
          placeholder: "Any",
          defaultValue: "any",
          options: [
            { value: "any", label: "Any" },
            { value: "0.05", label: "> 5% / yr" },
            { value: "0.08", label: "> 8% / yr" },
            { value: "0.10", label: "> 10% / yr" },
            { value: "0.15", label: "> 15% / yr" },
          ],
        },
        {
          key: "maxPayout",
          label: "Payout Ratio:",
          placeholder: "Any",
          defaultValue: "any",
          options: [
            { value: "any", label: "Any" },
            { value: "40", label: "< 40% (Conservative)" },
            { value: "60", label: "< 60% (Healthy)" },
            { value: "70", label: "< 70%" },
            { value: "80", label: "< 80%" },
          ],
        },
      ],
    },
    {
      id: "technical_risk",
      title: "Technical & Risk",
      accentClass: "text-amber-400",
      fields: [
        {
          key: "rsiMode",
          label: "RSI (14D):",
          placeholder: "Any",
          defaultValue: "any",
          options: [
            { value: "any", label: "Any RSI" },
            { value: "oversold", label: "Oversold (< 35)" },
            { value: "neutral", label: "Neutral (35 - 65)" },
            { value: "overbought", label: "Overbought (> 65)" },
          ],
        },
        {
          key: "beta",
          label: "Beta / Risk:",
          placeholder: "Any",
          defaultValue: "any",
          options: [
            { value: "any", label: "Any Beta" },
            { value: "low", label: "Low Beta (< 0.8)" },
            { value: "moderate", label: "Market (0.8 - 1.2)" },
            { value: "high", label: "High Beta (> 1.2)" },
          ],
        },
      ],
    },
    {
      id: "quality_health",
      title: "Quality & Health",
      accentClass: "text-primary",
      fields: [
        {
          key: "minQuality",
          label: "Min Quality:",
          placeholder: "Default (50)",
          defaultValue: "50",
          options: [
            { value: "any", label: "Any (All)" },
            { value: "50", label: "Good (> 50)" },
            { value: "70", label: "Strong (> 70)" },
            { value: "80", label: "Elite (> 80)" },
          ],
        },
        {
          key: "minMargin",
          label: "Oper Margin:",
          placeholder: "Any",
          defaultValue: "any",
          options: [
            { value: "any", label: "Any" },
            { value: "0.10", label: "> 10%" },
            { value: "0.15", label: "> 15%" },
            { value: "0.20", label: "> 20%" },
            { value: "0.30", label: "> 30%" },
          ],
        },
      ],
    },
  ],
  fetchSectors: () => getStocksSectors(),
  fetchData: async ({ page, limit, search, sector, filters, sortBy, sortDir }) => {
    const res = await getStocks({
      page,
      limit,
      search,
      sector,
      maxPe: filters.maxPe !== "any" ? Number(filters.maxPe) : undefined,
      minFcfYield: filters.minFcfYield !== "any" ? Number(filters.minFcfYield) : undefined,
      maxDe: filters.maxDe !== "any" ? Number(filters.maxDe) : undefined,
      minYield: filters.minYield !== "any" ? Number(filters.minYield) : undefined,
      minCagr: filters.minCagr !== "any" ? Number(filters.minCagr) : undefined,
      maxPayout: filters.maxPayout !== "any" ? Number(filters.maxPayout) : undefined,
      rsiMode: filters.rsiMode !== "any" ? filters.rsiMode : undefined,
      beta: filters.beta !== "any" ? filters.beta : undefined,
      minQuality: filters.minQuality !== "any" ? Number(filters.minQuality) : undefined,
      minMargin: filters.minMargin !== "any" ? Number(filters.minMargin) : undefined,
      sortBy: sortBy as StockSortField | undefined,
      sortDir,
      includePriceHistory: true,
      includeAggregates: true,
    });
    return {
      items: res.stocks,
      total: res.total,
      totalPages: res.totalPages,
      aggregates: res.aggregates,
    };
  },
  runAnalysis: (row, options) => {
    const stockData: StockDetail = {
      symbol: row.ticker,
      name: row.name || "",
      sector: row.sector || "",
      marketCap: row.market_cap ? Number(row.market_cap) : null,
      price: row.prev_close
        ? Number(row.prev_close)
        : row.current_price
          ? Number(row.current_price)
          : null,
      oneDayChange: row.one_day_change ? Number(row.one_day_change) : null,
      totalReturn: row.total_return ? Number(row.total_return) : null,
      peRatio: row.pe_ratio ? Number(row.pe_ratio) : null,
      fcfYield: row.fcf_yield ? Number(row.fcf_yield) : null,
      operatingMargins: row.operating_margins ? Number(row.operating_margins) : null,
      roe: row.roe ? Number(row.roe) : null,
      revenueGrowth: row.revenue_growth ? Number(row.revenue_growth) : null,
      epsGrowth5y: row.eps_growth_5y ? Number(row.eps_growth_5y) : null,
      deRatio: row.de_ratio ? Number(row.de_ratio) : null,
      currentRatio: row.current_ratio ? Number(row.current_ratio) : null,
      divYield: row.dividend_yield ? Number(row.dividend_yield) : null,
      divCagr5y: row.dividend_cagr_5y ? Number(row.dividend_cagr_5y) : null,
      payoutRatio: row.payout_ratio ? Number(row.payout_ratio) : null,
      rsi: row.rsi ? Number(row.rsi) : null,
      beta: row.beta ? Number(row.beta) : null,
      qualityScore: row.quality_score ? Number(row.quality_score) : null,
      growthScore: row.growth_score ? Number(row.growth_score) : null,
      incomeScore: row.income_score ? Number(row.income_score) : null,
      safetyMetric: row.safety_metric ? Number(row.safety_metric) : null,
      adaptiveScore: row.adaptive_total_score ? Number(row.adaptive_total_score) : null,
    };
    return analyzeSelectedStock(stockData, options);
  },
};

export const SCREENER_CONFIGS: Record<ScreenerMode, ScreenerModeConfig> = {
  etf: ETF_CONFIG,
  stock: STOCK_CONFIG,
};
