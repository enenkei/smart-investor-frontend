"use server";

import { db } from "@/lib/db";
import { strategies, fundamentalScores, etfScores, etfMetadata } from "@/lib/db/schema";
import { desc, sql, inArray, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export interface StrategyHoldingDetail {
  ticker: string;
  name: string;
  sector: string;
  price: number;
  dividend_yield: number;
  beta: number;
  score: number;
  type: "Stock" | "ETF";
}

interface CandidateRow {
  ticker: string;
  dividend_yield: number | null;
  beta: number | null;
  score: number | null;
  annual_return: number | null; // normalized decimal (e.g. 0.14 = 14%)
}

const RANK_WEIGHTS_8 = [0.18, 0.16, 0.14, 0.13, 0.11, 0.10, 0.09, 0.09];

function makeNormalizedWeights(tickersList: string[]): Record<string, number> {
  const weightsObj: Record<string, number> = {};
  if (tickersList.length === 0) return weightsObj;

  const raw = tickersList.map((_, i) => RANK_WEIGHTS_8[i] ?? 1 / tickersList.length);
  const sum = raw.reduce((acc, w) => acc + w, 0);
  if (sum <= 0) return weightsObj;

  let runningSum = 0;
  tickersList.forEach((ticker, i) => {
    if (i === tickersList.length - 1) {
      weightsObj[ticker] = Number(Math.max(0, 1 - runningSum).toFixed(4));
    } else {
      const normalized = Number((raw[i] / sum).toFixed(4));
      weightsObj[ticker] = normalized;
      runningSum += normalized;
    }
  });

  return weightsObj;
}

function computeConstituentMetrics(
  rows: CandidateRow[],
  weights: Record<string, number>,
  fallbackReturn: number,
  fallbackVol: number,
  diversificationFactor: number = 1.0
): { expectedReturn: number; expectedVolatility: number } {
  if (rows.length === 0) {
    return { expectedReturn: fallbackReturn, expectedVolatility: fallbackVol };
  }

  let returnWeightedSum = 0;
  let returnWeightTotal = 0;
  let betaWeightedSum = 0;
  let betaWeightTotal = 0;

  for (const r of rows) {
    const w = weights[r.ticker] ?? 1 / rows.length;
    if (r.annual_return != null && Number.isFinite(r.annual_return)) {
      // Clamp 1Y outliers to a realistic long-term annualized range (4% to 26%)
      const clamped = Math.min(0.26, Math.max(0.04, r.annual_return));
      returnWeightedSum += w * clamped;
      returnWeightTotal += w;
    }
    if (r.beta != null && Number.isFinite(r.beta) && r.beta > 0) {
      betaWeightedSum += w * Math.min(2.2, Math.max(0.3, r.beta));
      betaWeightTotal += w;
    }
  }

  const expectedReturn =
    returnWeightTotal > 0
      ? Number((returnWeightedSum / returnWeightTotal).toFixed(4))
      : fallbackReturn;

  const weightedBeta = betaWeightTotal > 0 ? betaWeightedSum / betaWeightTotal : 1.0;
  // Market baseline annualized volatility (~15.5%) scaled by portfolio beta & diversification factor
  const expectedVolatility =
    betaWeightTotal > 0
      ? Number(Math.min(0.30, Math.max(0.06, weightedBeta * 0.155 * diversificationFactor)).toFixed(4))
      : fallbackVol;

  return { expectedReturn, expectedVolatility };
}

const THEME_DEFINITIONS = [
  {
    id: "income-shield",
    name: "Income Shield",
    stockQuery: sql`
      WITH ranked AS (
        SELECT ticker, dividend_yield, beta, income_score AS score, total_return AS annual_return,
               ROW_NUMBER() OVER (PARTITION BY COALESCE(sector, 'Other') ORDER BY income_score DESC, dividend_yield DESC) AS sector_rn
        FROM fundamental_scores
        WHERE income_score >= 0.70
          AND dividend_yield > 2.0 AND dividend_yield < 16.0
          AND (beta IS NULL OR beta < 1.25)
          AND market_cap > 1000000000
      )
      SELECT ticker, dividend_yield, beta, score, annual_return
      FROM ranked
      WHERE sector_rn <= 2
      ORDER BY score DESC, dividend_yield DESC
      LIMIT 8
    `,
    etfQuery: sql`
      SELECT es.symbol AS ticker, es.annual_dividend_yield_pct AS dividend_yield, es.beta,
             es.income_score AS score, (em.one_year_perf / 100.0) AS annual_return
      FROM etf_scores es
      LEFT JOIN etf_metadata em ON em.symbol = es.symbol
      WHERE es.income_score >= 0.80
        AND es.annual_dividend_yield_pct >= 2.5
        AND (es.beta IS NULL OR es.beta < 1.15)
        AND es.total_assets > 50000000
      ORDER BY es.income_score DESC, es.annual_dividend_yield_pct DESC
      LIMIT 8
    `,
    fallbackReturn: 0.098,
    fallbackVol: 0.105,
  },
  {
    id: "blue-chip-growth",
    name: "Blue Chip Growth",
    stockQuery: sql`
      WITH ranked AS (
        SELECT ticker, dividend_yield, beta, growth_score AS score, total_return AS annual_return, revenue_growth,
               ROW_NUMBER() OVER (PARTITION BY COALESCE(sector, 'Other') ORDER BY growth_score DESC, revenue_growth DESC) AS sector_rn
        FROM fundamental_scores
        WHERE growth_score >= 0.80
          AND market_cap > 10000000000
          AND revenue_growth > 0.08
      )
      SELECT ticker, dividend_yield, beta, score, annual_return
      FROM ranked
      WHERE sector_rn <= 2
      ORDER BY score DESC, revenue_growth DESC
      LIMIT 8
    `,
    etfQuery: sql`
      SELECT es.symbol AS ticker, es.annual_dividend_yield_pct AS dividend_yield, es.beta,
             es.growth_score AS score, (em.one_year_perf / 100.0) AS annual_return
      FROM etf_scores es
      LEFT JOIN etf_metadata em ON em.symbol = es.symbol
      WHERE es.growth_score >= 0.85
        AND es.total_assets > 100000000
      ORDER BY es.growth_score DESC, es.total_assets DESC
      LIMIT 8
    `,
    fallbackReturn: 0.165,
    fallbackVol: 0.185,
  },
  {
    id: "deep-value-recovery",
    name: "Deep Value Recovery",
    stockQuery: sql`
      WITH ranked AS (
        SELECT ticker, dividend_yield, beta, quality_score AS score, total_return AS annual_return, pe_ratio, fcf_yield,
               ROW_NUMBER() OVER (PARTITION BY COALESCE(sector, 'Other') ORDER BY pe_ratio ASC, fcf_yield DESC NULLS LAST) AS sector_rn
        FROM fundamental_scores
        WHERE pe_ratio > 4.0 AND pe_ratio < 18.0
          AND market_cap > 2000000000
          AND quality_score >= 0.45
      )
      SELECT ticker, dividend_yield, beta, score, annual_return
      FROM ranked
      WHERE sector_rn <= 2
      ORDER BY pe_ratio ASC, fcf_yield DESC NULLS LAST
      LIMIT 8
    `,
    etfQuery: sql`
      SELECT es.symbol AS ticker, es.annual_dividend_yield_pct AS dividend_yield, es.beta,
             es.efficiency_score AS score, (em.one_year_perf / 100.0) AS annual_return
      FROM etf_scores es
      LEFT JOIN etf_metadata em ON em.symbol = es.symbol
      WHERE es.efficiency_score >= 0.85
        AND es.total_assets > 50000000
      ORDER BY es.efficiency_score DESC, es.balanced_score DESC
      LIMIT 8
    `,
    fallbackReturn: 0.128,
    fallbackVol: 0.148,
  },
  {
    id: "dividend-growth",
    name: "Dividend Aristocrats",
    stockQuery: sql`
      WITH ranked AS (
        SELECT ticker, dividend_yield, beta, dividend_growth_score AS score, total_return AS annual_return, dividend_cagr_5y,
               ROW_NUMBER() OVER (PARTITION BY COALESCE(sector, 'Other') ORDER BY dividend_growth_score DESC, dividend_cagr_5y DESC) AS sector_rn
        FROM fundamental_scores
        WHERE dividend_growth_score >= 0.75
          AND dividend_cagr_5y > 0.03
          AND dividend_yield >= 1.0
          AND market_cap > 5000000000
      )
      SELECT ticker, dividend_yield, beta, score, annual_return
      FROM ranked
      WHERE sector_rn <= 2
      ORDER BY score DESC, dividend_cagr_5y DESC
      LIMIT 8
    `,
    etfQuery: sql`
      SELECT es.symbol AS ticker, es.annual_dividend_yield_pct AS dividend_yield, es.beta,
             (es.income_score + es.safety_score) / 2.0 AS score, (em.one_year_perf / 100.0) AS annual_return
      FROM etf_scores es
      LEFT JOIN etf_metadata em ON em.symbol = es.symbol
      WHERE es.income_score >= 0.75
        AND es.safety_score >= 0.60
        AND es.annual_dividend_yield_pct >= 2.0
        AND es.total_assets > 100000000
      ORDER BY (es.income_score + es.safety_score) DESC
      LIMIT 8
    `,
    fallbackReturn: 0.118,
    fallbackVol: 0.118,
  },
  {
    id: "high-quality",
    name: "Quality Kings",
    stockQuery: sql`
      WITH ranked AS (
        SELECT ticker, dividend_yield, beta, quality_score AS score, total_return AS annual_return, roe,
               ROW_NUMBER() OVER (PARTITION BY COALESCE(sector, 'Other') ORDER BY quality_score DESC, roe DESC) AS sector_rn
        FROM fundamental_scores
        WHERE quality_score >= 0.80
          AND roe > 0.15
          AND market_cap > 10000000000
      )
      SELECT ticker, dividend_yield, beta, score, annual_return
      FROM ranked
      WHERE sector_rn <= 2
      ORDER BY score DESC, roe DESC
      LIMIT 8
    `,
    etfQuery: sql`
      SELECT es.symbol AS ticker, es.annual_dividend_yield_pct AS dividend_yield, es.beta,
             (es.safety_score + es.efficiency_score) / 2.0 AS score, (em.one_year_perf / 100.0) AS annual_return
      FROM etf_scores es
      LEFT JOIN etf_metadata em ON em.symbol = es.symbol
      WHERE es.safety_score >= 0.80
        AND es.efficiency_score >= 0.70
        AND es.total_assets > 100000000
      ORDER BY (es.safety_score + es.efficiency_score) DESC
      LIMIT 8
    `,
    fallbackReturn: 0.145,
    fallbackVol: 0.135,
  },
  {
    id: "total-return-titan",
    name: "Total Return Titan",
    stockQuery: sql`
      WITH ranked AS (
        SELECT ticker, dividend_yield, beta, adaptive_total_score AS score, total_return AS annual_return, quality_score,
               ROW_NUMBER() OVER (PARTITION BY COALESCE(sector, 'Other') ORDER BY adaptive_total_score DESC, quality_score DESC) AS sector_rn
        FROM fundamental_scores
        WHERE adaptive_total_score >= 0.75
          AND market_cap > 5000000000
      )
      SELECT ticker, dividend_yield, beta, score, annual_return
      FROM ranked
      WHERE sector_rn <= 2
      ORDER BY score DESC, quality_score DESC
      LIMIT 8
    `,
    etfQuery: sql`
      SELECT es.symbol AS ticker, es.annual_dividend_yield_pct AS dividend_yield, es.beta,
             es.balanced_score AS score, (em.one_year_perf / 100.0) AS annual_return
      FROM etf_scores es
      LEFT JOIN etf_metadata em ON em.symbol = es.symbol
      WHERE es.balanced_score >= 0.75
        AND es.total_assets > 100000000
      ORDER BY es.balanced_score DESC, es.growth_score DESC
      LIMIT 8
    `,
    fallbackReturn: 0.134,
    fallbackVol: 0.138,
  },
];

function mapCandidateRows(rows: Record<string, unknown>[]): CandidateRow[] {
  return rows.map((r) => ({
    ticker: String(r.ticker),
    dividend_yield: r.dividend_yield != null ? Number(r.dividend_yield) : null,
    beta: r.beta != null ? Number(r.beta) : null,
    score: r.score != null ? Number(r.score) : null,
    annual_return: r.annual_return != null ? Number(r.annual_return) : null,
  }));
}

export async function generatePreBuiltStrategies() {
  try {
    for (const theme of THEME_DEFINITIONS) {
      const stockRows = mapCandidateRows((await db.execute(theme.stockQuery)).rows as any[]);
      const etfRows = mapCandidateRows((await db.execute(theme.etfQuery)).rows as any[]);
      const mixRows = [...stockRows.slice(0, 4), ...etfRows.slice(0, 4)];

      const stockTickers = stockRows.map((r) => r.ticker);
      const etfTickers = etfRows.map((r) => r.ticker);
      const mixTickers = mixRows.map((r) => r.ticker);

      const stockWeights = makeNormalizedWeights(stockTickers);
      const etfWeights = makeNormalizedWeights(etfTickers);
      const mixWeights = makeNormalizedWeights(mixTickers);

      const stockMetrics = computeConstituentMetrics(
        stockRows,
        stockWeights,
        theme.fallbackReturn,
        theme.fallbackVol,
        1.0
      );
      const etfMetrics = computeConstituentMetrics(
        etfRows,
        etfWeights,
        Number((theme.fallbackReturn * 0.92).toFixed(4)),
        Number((theme.fallbackVol * 0.88).toFixed(4)),
        0.9
      );
      const mixMetrics = computeConstituentMetrics(
        mixRows,
        mixWeights,
        Number((theme.fallbackReturn * 0.96).toFixed(4)),
        Number((theme.fallbackVol * 0.93).toFixed(4)),
        0.94
      );

      const strategiesToSave = [
        {
          slug: `${theme.id}-stocks`,
          display_name: `${theme.name} (Stocks)`,
          tickers: stockTickers,
          weights: stockWeights,
          expected_return: stockMetrics.expectedReturn,
          expected_volatility: stockMetrics.expectedVolatility,
          mode: "stocks",
        },
        {
          slug: `${theme.id}-etf`,
          display_name: `${theme.name} (ETF)`,
          tickers: etfTickers,
          weights: etfWeights,
          expected_return: etfMetrics.expectedReturn,
          expected_volatility: etfMetrics.expectedVolatility,
          mode: "etf",
        },
        {
          slug: `${theme.id}-mix`,
          display_name: `${theme.name} (Mix)`,
          tickers: mixTickers,
          weights: mixWeights,
          expected_return: mixMetrics.expectedReturn,
          expected_volatility: mixMetrics.expectedVolatility,
          mode: "mix",
        },
      ];

      for (const item of strategiesToSave) {
        await db
          .insert(strategies)
          .values({
            slug: item.slug,
            display_name: item.display_name,
            tickers: item.tickers,
            weights: item.weights,
            expected_return: item.expected_return,
            expected_volatility: item.expected_volatility,
            mode: item.mode,
            updated_at: new Date(),
          })
          .onConflictDoUpdate({
            target: strategies.slug,
            set: {
              display_name: item.display_name,
              tickers: item.tickers,
              weights: item.weights,
              expected_return: item.expected_return,
              expected_volatility: item.expected_volatility,
              mode: item.mode,
              updated_at: new Date(),
            },
          });
      }
    }

    return { success: true };
  } catch (error) {
    console.error("Error generating pre-built strategies:", error);
    throw error;
  }
}

export async function getStrategies() {
  try {
    let result = await db.query.strategies.findMany({
      orderBy: [desc(strategies.updated_at)],
    });

    if (!result || result.length === 0) {
      await generatePreBuiltStrategies();
      result = await db.query.strategies.findMany({
        orderBy: [desc(strategies.updated_at)],
      });
    }

    return result;
  } catch (error) {
    console.error("Error fetching strategies:", error);
    return [];
  }
}

export async function reseedPreBuiltStrategies() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || (session.user as any).role !== "ADMIN") {
      return { success: false, error: "Forbidden: Admin privileges required" };
    }

    await generatePreBuiltStrategies();
    revalidatePath("/portfolio");
    return { success: true };
  } catch (error: any) {
    console.error("Error reseeding strategies:", error);
    return { success: false, error: error.message };
  }
}

export async function getStrategyHoldingsDetails(tickersList: string[]): Promise<StrategyHoldingDetail[]> {
  if (!tickersList || tickersList.length === 0) return [];

  try {
    const stocks = await db
      .select({
        ticker: fundamentalScores.ticker,
        name: fundamentalScores.name,
        sector: fundamentalScores.sector,
        current_price: fundamentalScores.current_price,
        dividend_yield: fundamentalScores.dividend_yield,
        beta: fundamentalScores.beta,
        score: fundamentalScores.adaptive_total_score,
      })
      .from(fundamentalScores)
      .where(inArray(fundamentalScores.ticker, tickersList));

    const etfs = await db
      .select({
        symbol: etfMetadata.symbol,
        etf_name: etfMetadata.etf_name,
        asset_class: etfMetadata.asset_class,
        previous_closing_price: etfMetadata.previous_closing_price,
        annual_dividend_yield_pct: etfMetadata.annual_dividend_yield_pct,
        beta: etfScores.beta,
        score: etfScores.balanced_score,
      })
      .from(etfMetadata)
      .leftJoin(etfScores, eq(etfMetadata.symbol, etfScores.symbol))
      .where(inArray(etfMetadata.symbol, tickersList));

    const stockMap = new Map(stocks.map((s) => [s.ticker.toUpperCase(), s]));
    const etfMap = new Map(etfs.map((e) => [e.symbol.toUpperCase(), e]));

    return tickersList
      .map((rawTicker) => {
        const t = rawTicker.toUpperCase();
        if (stockMap.has(t)) {
          const s = stockMap.get(t)!;
          return {
            ticker: s.ticker,
            name: s.name || s.ticker,
            sector: s.sector || "Equities",
            price: s.current_price ?? 0,
            dividend_yield: s.dividend_yield ?? 0,
            beta: s.beta ?? 1.0,
            score: s.score ?? 0.5,
            type: "Stock" as const,
          };
        } else if (etfMap.has(t)) {
          const e = etfMap.get(t)!;
          return {
            ticker: e.symbol,
            name: e.etf_name || e.symbol,
            sector: e.asset_class || "ETF",
            price: e.previous_closing_price ?? 0,
            dividend_yield: e.annual_dividend_yield_pct ?? 0,
            beta: e.beta ?? 1.0,
            score: e.score ?? 0.5,
            type: "ETF" as const,
          };
        }
        return {
          ticker: rawTicker,
          name: rawTicker,
          sector: "Asset",
          price: 0,
          dividend_yield: 0,
          beta: 1.0,
          score: 0.5,
          type: "Stock" as const,
        };
      })
      .filter(Boolean);
  } catch (err) {
    console.error("Error fetching strategy holdings details:", err);
    return [];
  }
}
