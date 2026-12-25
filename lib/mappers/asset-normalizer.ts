import type { EtfMetadata, FundamentalScore } from "@/lib/db/schema";

/**
 * Canonical Asset Unit Normalizer
 *
 * Standardizes all percentage metrics emitted in DTOs to percentage points
 * (e.g., 3.5 means 3.5%, 0.03 means 0.03%) so UI components, charts, and
 * downstream calculators/AI tools never rely on ad-hoc scaling heuristics.
 */

export function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

/**
 * Converts a decimal ratio (e.g. 0.035 -> 3.5, 0.0003 -> 0.03) to percentage points.
 */
export function decimalToPercent(value: unknown): number | null {
  const num = toNullableNumber(value);
  if (num === null) return null;
  return Number((num * 100).toFixed(4));
}

/**
 * Passes through columns that are already stored in percentage points
 * (e.g. 0.03 = 0.03%, 0.73 = 0.73%, 3.5 = 3.5%) without heuristic scaling.
 */
export function percentPoints(value: unknown): number | null {
  const num = toNullableNumber(value);
  if (num === null) return null;
  return Number(num.toFixed(4));
}

/**
 * Legacy alias retained for callers that pass already-normalized percentage points.
 */
export const normalizeMaybeDecimalPercent = percentPoints;

export interface NormalizedComparisonItem {
  symbol: string;
  name: string;
  type: "STOCK" | "ETF";
  sectorOrClass: string;
  price: number | null;
  peRatio: number | null;
  /** Percentage points (e.g. 5.4 = 5.4%) */
  fcfYield: number | null;
  /** Percentage points (e.g. 0.03 = 0.03%) */
  expenseRatio: number | null;
  /** Percentage points (e.g. 3.5 = 3.5%) */
  divYield: number | null;
  /** Percentage points (e.g. 8.2 = 8.2%) */
  divCagr5y: number | null;
  /** Percentage points (e.g. 45.0 = 45.0%) */
  payoutRatio: number | null;
  /** Percentage points (e.g. 28.5 = 28.5%) */
  operatingMargins: number | null;
  /** Percentage points (e.g. 19.2 = 19.2%) */
  roe: number | null;
  deRatio: number | null;
  currentRatio: number | null;
  marketCapOrAssets: number | null;
  numOfHoldings: number | null;
  pctInTop10: number | null;
  rsi: number | null;
  beta: number | null;
  /** Percentage points */
  oneDayChange: number | null;
  /** Percentage points */
  oneYearPerf: number | null;
  qualityScore: number | null;
  adaptiveScore: number | null;
}

export function normalizeComparisonStock(
  stock: Partial<FundamentalScore> & { ticker: string }
): NormalizedComparisonItem {
  return {
    symbol: stock.ticker,
    name: stock.name || "",
    type: "STOCK",
    sectorOrClass: stock.sector || "Equities",
    price: toNullableNumber(stock.prev_close) ?? toNullableNumber(stock.current_price),
    peRatio: toNullableNumber(stock.pe_ratio),
    fcfYield: decimalToPercent(stock.fcf_yield),
    expenseRatio: null,
    divYield: percentPoints(stock.dividend_yield),
    divCagr5y: percentPoints(stock.dividend_cagr_5y),
    payoutRatio: percentPoints(stock.payout_ratio),
    operatingMargins: percentPoints(stock.operating_margins),
    roe: percentPoints(stock.roe),
    deRatio: toNullableNumber(stock.de_ratio),
    currentRatio: toNullableNumber(stock.current_ratio),
    marketCapOrAssets: toNullableNumber(stock.market_cap),
    numOfHoldings: null,
    pctInTop10: null,
    rsi: toNullableNumber(stock.rsi),
    beta: toNullableNumber(stock.beta),
    oneDayChange: toNullableNumber(stock.one_day_change),
    oneYearPerf: decimalToPercent(stock.total_return),
    qualityScore: toNullableNumber(stock.quality_score),
    adaptiveScore: toNullableNumber(stock.adaptive_total_score),
  };
}

export function normalizeComparisonEtf(
  etf: Partial<EtfMetadata> & { symbol: string }
): NormalizedComparisonItem {
  return {
    symbol: etf.symbol,
    name: etf.etf_name || "",
    type: "ETF",
    sectorOrClass: etf.etf_database_category || etf.asset_class || "ETF",
    price: toNullableNumber(etf.previous_closing_price),
    peRatio: toNullableNumber(etf.pe_ratio),
    fcfYield: null,
    expenseRatio: decimalToPercent(etf.expense_ratio),
    divYield: toNullableNumber(etf.annual_dividend_yield_pct),
    divCagr5y: null,
    payoutRatio: null,
    operatingMargins: null,
    roe: null,
    deRatio: null,
    currentRatio: null,
    marketCapOrAssets: toNullableNumber(etf.total_assets),
    numOfHoldings: toNullableNumber(etf.num_of_holdings),
    pctInTop10: toNullableNumber(etf.pct_in_top_10),
    rsi: toNullableNumber(etf.rsi),
    beta: toNullableNumber(etf.beta),
    oneDayChange: toNullableNumber(etf.one_day_change),
    oneYearPerf: toNullableNumber(etf.one_year_perf),
    qualityScore: null,
    adaptiveScore: null,
  };
}
