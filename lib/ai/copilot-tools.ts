import { tool } from "ai";
import { z } from "zod";
import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  etfMetadata,
  fundamentalScores,
  userAssets,
  userPortfolios,
  watchlists,
} from "@/lib/db/schema";
import {
  getBenchmarkData,
  getETFs,
  getMarketNews,
  getMarketSentiment,
  getStocks,
  getTickerForComparison,
  type EtfSortField,
  type SortDirection,
  type StockSortField,
} from "@/controllers/stock-data-controller";
import { simulateDividendSnowball } from "@/lib/finance/dividend-snowball";
import {
  computePortfolioSummary,
  simulateWhatIfAddition,
  type PortfolioPositionInput,
} from "@/lib/finance/portfolio-summary";

export type CopilotUiAction =
  | {
      type: "apply_screener_filters";
      label: string;
      mode: "etf" | "stock";
      params: Record<string, string>;
    }
  | {
      type: "open_comparison_duel";
      label: string;
      symbolA: string;
      symbolB: string;
    }
  | {
      type: "open_snowball_simulator";
      label: string;
      ticker: string;
      yieldPct?: number;
      divCagr?: number;
    }
  | {
      type: "suggest_watchlist_add";
      label: string;
      symbol: string;
    };

async function loadUserPortfolioPositions(
  userId: number,
  portfolioId?: number
): Promise<{
  portfolio: { id: number; name: string } | null;
  positions: PortfolioPositionInput[];
}> {
  const portfolios = await db
    .select({ id: userPortfolios.id, name: userPortfolios.name })
    .from(userPortfolios)
    .where(eq(userPortfolios.owner_id, userId));

  if (portfolios.length === 0) {
    return { portfolio: null, positions: [] };
  }

  const target =
    (portfolioId ? portfolios.find((p) => p.id === portfolioId) : null) ?? portfolios[0];

  const holdings = await db
    .select({
      symbol: userAssets.symbol,
      shares: userAssets.shares,
    })
    .from(userAssets)
    .where(eq(userAssets.portfolio_id, target.id));

  const enriched = await Promise.all(
    holdings.map(async (h) => {
      const info = await getTickerForComparison(h.symbol);
      return {
        symbol: h.symbol,
        shares: Number(h.shares ?? 0),
        price: info?.price ?? null,
        dividendYieldPct: info?.divYield ?? null,
        beta: info?.beta ?? null,
        sector: info?.sectorOrClass ?? "Other",
      } satisfies PortfolioPositionInput;
    })
  );

  return {
    portfolio: { id: target.id, name: target.name || `Portfolio #${target.id}` },
    positions: enriched,
  };
}

export function createCopilotTools(userId: number) {
  return {
    screen_stocks: tool({
      description:
        "Screen stocks in the database by valuation, quality, dividend metrics, technical RSI, beta, sector, or keyword. Returns up to 10 top matching stocks plus full-filtered aggregate stats.",
      inputSchema: z.object({
        search: z.string().optional().describe("Optional ticker(s) or company keyword"),
        sector: z.string().optional().describe("Sector name (e.g. Technology, Healthcare, Financials)"),
        maxPe: z.number().optional().describe("Maximum P/E ratio"),
        minFcfYield: z.number().optional().describe("Minimum FCF yield as decimal (e.g. 0.05 for 5%)"),
        maxDe: z.number().optional().describe("Maximum Debt-to-Equity ratio"),
        minYield: z.number().optional().describe("Minimum dividend yield (e.g. 0.02 for 2%)"),
        minCagr: z.number().optional().describe("Minimum 5Y dividend CAGR as decimal (e.g. 0.08 for 8%)"),
        maxPayout: z.number().optional().describe("Maximum payout ratio in percent (e.g. 60)"),
        minQuality: z.number().optional().describe("Minimum quality score (0-100)"),
        minMargin: z.number().optional().describe("Minimum operating margin as decimal (e.g. 0.20)"),
        rsiMode: z.enum(["oversold", "neutral", "overbought"]).optional(),
        beta: z.enum(["low", "moderate", "high"]).optional(),
        sortBy: z
          .enum([
            "quality_score",
            "pe_ratio",
            "fcf_yield",
            "dividend_yield",
            "dividend_cagr_5y",
            "rsi",
            "market_cap",
            "total_return",
          ])
          .optional(),
        sortDir: z.enum(["asc", "desc"]).optional(),
        limit: z.number().min(1).max(10).optional(),
      }),
      execute: async (input) => {
        const res = await getStocks({
          page: 1,
          limit: Math.min(input.limit ?? 8, 10),
          search: input.search,
          sector: input.sector,
          maxPe: input.maxPe,
          minFcfYield: input.minFcfYield,
          maxDe: input.maxDe,
          minYield: input.minYield,
          minCagr: input.minCagr,
          maxPayout: input.maxPayout,
          minQuality: input.minQuality,
          minMargin: input.minMargin,
          rsiMode: input.rsiMode,
          beta: input.beta,
          sortBy: input.sortBy as StockSortField | undefined,
          sortDir: (input.sortDir ?? "desc") as SortDirection,
          includePriceHistory: false,
          includeAggregates: true,
        });

        return {
          totalMatches: res.total,
          aggregates: res.aggregates,
          stocks: res.stocks.map((s) => ({
            symbol: s.ticker,
            name: s.name,
            sector: s.sector,
            price: s.prev_close ?? s.current_price,
            peRatio: s.pe_ratio,
            fcfYieldPct: s.fcf_yield != null ? Number((Number(s.fcf_yield) * 100).toFixed(2)) : null,
            divYield: s.dividend_yield,
            divCagr5y: s.dividend_cagr_5y,
            payoutRatio: s.payout_ratio,
            deRatio: s.de_ratio,
            rsi: s.rsi,
            beta: s.beta,
            qualityScore: s.quality_score,
          })),
        };
      },
    }),

    screen_etfs: tool({
      description:
        "Screen ETFs by expense ratio, total assets (AUM), dividend yield, ratings, leveraged/inverse flags, RSI, beta, or category. Returns up to 10 matching ETFs plus aggregates.",
      inputSchema: z.object({
        search: z.string().optional(),
        sector: z.string().optional().describe("ETF category or asset class"),
        maxExpense: z.number().optional().describe("Max expense ratio in percent (e.g. 0.20 for 0.20%)"),
        minYield: z.number().optional().describe("Minimum annual dividend yield in percent (e.g. 3.5)"),
        minAssets: z.number().optional().describe("Minimum total assets in dollars (e.g. 1000000000)"),
        isLeveraged: z.boolean().optional(),
        isInverse: z.boolean().optional(),
        rsiMode: z.enum(["oversold", "neutral", "overbought"]).optional(),
        beta: z.enum(["low", "moderate", "high"]).optional(),
        dividendRating: z.enum(["A", "B", "C", "D"]).optional(),
        expensesRating: z.enum(["A", "B", "C", "D"]).optional(),
        sortBy: z
          .enum([
            "total_assets",
            "expense_ratio",
            "annual_dividend_yield_pct",
            "ytd_price_change",
            "one_year_perf",
            "rsi",
            "beta",
          ])
          .optional(),
        sortDir: z.enum(["asc", "desc"]).optional(),
        limit: z.number().min(1).max(10).optional(),
      }),
      execute: async (input) => {
        const res = await getETFs({
          page: 1,
          limit: Math.min(input.limit ?? 8, 10),
          search: input.search,
          sector: input.sector,
          maxExpense: input.maxExpense,
          minYield: input.minYield,
          minAssets: input.minAssets,
          isLeveraged: input.isLeveraged,
          isInverse: input.isInverse,
          rsiMode: input.rsiMode,
          beta: input.beta,
          dividendRating: input.dividendRating,
          expensesRating: input.expensesRating,
          sortBy: input.sortBy as EtfSortField | undefined,
          sortDir: (input.sortDir ?? "desc") as SortDirection,
          includeAggregates: true,
        });

        return {
          totalMatches: res.total,
          aggregates: res.aggregates,
          etfs: res.etfs.map((e) => ({
            symbol: e.symbol,
            name: e.etf_name,
            category: e.sector,
            price: e.previous_closing_price,
            expenseRatioPct: e.expense_ratio != null ? Number((Number(e.expense_ratio) * 100).toFixed(2)) : null,
            divYieldPct: e.annual_dividend_yield_pct,
            totalAssets: e.total_assets,
            ytdPerfPct: e.ytd_price_change,
            oneYearPerfPct: e.one_year_perf,
            rsi: e.rsi,
            beta: e.beta,
            isLeveraged: e.is_leveraged,
            isInverse: e.is_inverse,
            taxForm: e.tax_form,
          })),
        };
      },
    }),

    get_ticker_profile: tool({
      description:
        "Fetch complete normalized quantitative profile for a single stock or ETF plus sector/category peer median benchmarks.",
      inputSchema: z.object({
        symbol: z.string().min(1).describe("Ticker symbol (e.g. AAPL, SCHD, VOO)"),
      }),
      execute: async ({ symbol }) => {
        const item = await getTickerForComparison(symbol);
        if (!item) {
          return { found: false, symbol: symbol.toUpperCase(), message: "Ticker not found in database." };
        }

        let peerBenchmarks: Record<string, number | null> = {};
        try {
          if (item.type === "STOCK" && item.sectorOrClass) {
            const rows = await db
              .select({
                medianPe: sql<number>`PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY ${fundamentalScores.pe_ratio})`,
                medianQuality: sql<number>`PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY ${fundamentalScores.quality_score})`,
                medianRsi: sql<number>`PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY ${fundamentalScores.rsi})`,
              })
              .from(fundamentalScores)
              .where(eq(fundamentalScores.sector, item.sectorOrClass));
            peerBenchmarks = {
              sectorMedianPe: rows[0]?.medianPe != null ? Number(Number(rows[0].medianPe).toFixed(1)) : null,
              sectorMedianQuality: rows[0]?.medianQuality != null ? Number(Number(rows[0].medianQuality).toFixed(1)) : null,
              sectorMedianRsi: rows[0]?.medianRsi != null ? Number(Number(rows[0].medianRsi).toFixed(1)) : null,
            };
          } else if (item.type === "ETF" && item.sectorOrClass) {
            const rows = await db
              .select({
                medianExpense: sql<number>`PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY ${etfMetadata.expense_ratio})`,
                medianYield: sql<number>`PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY ${etfMetadata.annual_dividend_yield_pct})`,
              })
              .from(etfMetadata)
              .where(eq(etfMetadata.etf_database_category, item.sectorOrClass));
            peerBenchmarks = {
              categoryMedianExpensePct:
                rows[0]?.medianExpense != null ? Number((Number(rows[0].medianExpense) * 100).toFixed(2)) : null,
              categoryMedianYieldPct:
                rows[0]?.medianYield != null ? Number(Number(rows[0].medianYield).toFixed(2)) : null,
            };
          }
        } catch {
          // Peer benchmark is optional enrichment
        }

        return { found: true, profile: item, peerBenchmarks };
      },
    }),

    compare_tickers: tool({
      description:
        "Compare 2 to 4 stocks or ETFs side-by-side with normalized quantitative metrics.",
      inputSchema: z.object({
        symbols: z.array(z.string().min(1)).min(2).max(4),
      }),
      execute: async ({ symbols }) => {
        const results = await Promise.all(symbols.map((s) => getTickerForComparison(s)));
        return {
          items: results.filter(Boolean),
          notFound: symbols.filter((_, i) => !results[i]),
        };
      },
    }),

    get_market_context: tool({
      description:
        "Retrieve recent market news (optionally filtered to a ticker), overall news sentiment score, and major market benchmark indices (^GSPC, ^IXIC, ^VIX, etc.).",
      inputSchema: z.object({
        ticker: z.string().optional().describe("Optional ticker symbol to filter news headlines"),
      }),
      execute: async ({ ticker }) => {
        const [newsRes, sentiment, benchmarks] = await Promise.all([
          getMarketNews(1, 8, ticker?.trim().toUpperCase()),
          getMarketSentiment(),
          getBenchmarkData(),
        ]);

        return {
          overallNewsSentiment: Number(sentiment.toFixed(3)),
          benchmarks: benchmarks.map((b: any) => ({
            symbol: b.symbol,
            name: b.name,
            price: b.price ?? b.current_price ?? null,
            changePct: b.change_percent ?? b.one_day_change ?? null,
          })),
          recentHeadlines: newsRes.news.map((n: any) => ({
            title: n.title,
            source: n.source,
            publishedAt: n.time_published,
            sentimentLabel: n.overall_sentiment_label,
            sentimentScore: n.overall_sentiment_score,
          })),
        };
      },
    }),

    get_user_portfolio_context: tool({
      description:
        "Inspect the logged-in user's saved portfolios, current holdings, weighted dividend yield, annual passive income, weighted beta, sector concentration, and watchlist.",
      inputSchema: z.object({
        portfolioId: z.number().optional().describe("Optional specific portfolio ID to focus on"),
      }),
      execute: async ({ portfolioId }) => {
        const [{ portfolio, positions }, userPortfoliosList, userWatchlist] = await Promise.all([
          loadUserPortfolioPositions(userId, portfolioId),
          db
            .select({ id: userPortfolios.id, name: userPortfolios.name, rating: userPortfolios.rating })
            .from(userPortfolios)
            .where(eq(userPortfolios.owner_id, userId)),
          db
            .select({ symbol: watchlists.symbol })
            .from(watchlists)
            .where(eq(watchlists.owner_id, userId)),
        ]);

        const summary = computePortfolioSummary(positions);

        return {
          availablePortfolios: userPortfoliosList,
          activePortfolio: portfolio,
          summary,
          holdings: positions,
          watchlistSymbols: userWatchlist.map((w) => w.symbol),
        };
      },
    }),

    simulate_dividend_snowball: tool({
      description:
        "Run the deterministic monthly DRIP & dividend snowball compounding engine. Automatically models NAV-based distributions for >10% yield covered-call funds.",
      inputSchema: z.object({
        startingPrincipal: z.number().min(0),
        monthlyContribution: z.number().min(0),
        dividendYieldPct: z.number().min(0).max(50),
        dividendGrowthRatePct: z.number().min(-20).max(25),
        priceGrowthRatePct: z.number().min(-25).max(20),
        years: z.number().min(1).max(40),
        dripEnabled: z.boolean().default(true),
      }),
      execute: async (input) => {
        const sim = simulateDividendSnowball(input);
        const milestones = sim.schedule.filter(
          (row) => row.year === 5 || row.year === 10 || row.year === 15 || row.year === input.years
        );
        return {
          finalPortfolioValue: sim.finalPortfolioValue,
          totalContributed: sim.totalContributed,
          finalMonthlyDividends: sim.finalMonthlyDividends,
          finalAnnualDividends: sim.finalAnnualDividends,
          finalYieldOnCostPct: sim.finalYieldOnCost,
          crossoverYear: sim.crossoverYear,
          dripBonusCapital: sim.dripBonusCapital,
          highYieldNavDecayMode: input.dividendYieldPct > 10,
          milestones,
        };
      },
    }),

    simulate_portfolio_what_if: tool({
      description:
        "Simulate adding a dollar allocation of a candidate stock or ETF to the user's portfolio and calculate exact before/after yield, annual income, beta, and sector concentration deltas.",
      inputSchema: z.object({
        candidateSymbol: z.string().min(1),
        allocationDollars: z.number().min(100),
        portfolioId: z.number().optional(),
      }),
      execute: async ({ candidateSymbol, allocationDollars, portfolioId }) => {
        const [{ portfolio, positions }, candidate] = await Promise.all([
          loadUserPortfolioPositions(userId, portfolioId),
          getTickerForComparison(candidateSymbol),
        ]);

        if (!candidate) {
          return { ok: false, error: `Ticker ${candidateSymbol.toUpperCase()} not found.` };
        }

        const result = simulateWhatIfAddition(positions, {
          symbol: candidate.symbol,
          price: candidate.price,
          dividendYieldPct: candidate.divYield,
          beta: candidate.beta,
          sector: candidate.sectorOrClass,
          allocationDollars,
        });

        return {
          ok: true,
          portfolioName: portfolio?.name ?? "New Portfolio",
          candidate: {
            symbol: candidate.symbol,
            name: candidate.name,
            type: candidate.type,
            divYieldPct: candidate.divYield,
            beta: candidate.beta,
            sector: candidate.sectorOrClass,
          },
          simulation: result,
        };
      },
    }),

    propose_ui_action: tool({
      description:
        "Emit a clickable UI action button in the Copilot chat so the user can jump straight to a filtered screener view, open a Head-to-Head Comparison Duel, launch the Dividend Snowball simulator, or confirm adding a ticker to their watchlist.",
      inputSchema: z.object({
        actionType: z.enum([
          "apply_screener_filters",
          "open_comparison_duel",
          "open_snowball_simulator",
          "suggest_watchlist_add",
        ]),
        label: z.string().describe("Short button label shown to the user"),
        mode: z.enum(["etf", "stock"]).optional(),
        filterParams: z
          .array(
            z.object({
              key: z.string().describe("Query param key (e.g. f_rsiMode, f_minQuality, sector)"),
              value: z.string().describe("Query param value (e.g. oversold, 75, Technology)"),
            })
          )
          .optional()
          .describe("Optional URL filter params for the screener"),
        symbolA: z.string().optional(),
        symbolB: z.string().optional(),
        ticker: z.string().optional(),
        yieldPct: z.number().optional(),
        divCagr: z.number().optional(),
      }),
      execute: async (input): Promise<{ emitted: true; uiAction: CopilotUiAction }> => {
        if (input.actionType === "apply_screener_filters") {
          const paramsMap: Record<string, string> = {};
          for (const entry of input.filterParams ?? []) {
            if (entry.key && entry.value) {
              paramsMap[entry.key] = entry.value;
            }
          }
          return {
            emitted: true,
            uiAction: {
              type: "apply_screener_filters",
              label: input.label,
              mode: input.mode ?? "stock",
              params: paramsMap,
            },
          };
        }
        if (input.actionType === "open_comparison_duel") {
          return {
            emitted: true,
            uiAction: {
              type: "open_comparison_duel",
              label: input.label,
              symbolA: (input.symbolA || "VOO").toUpperCase(),
              symbolB: (input.symbolB || "SCHD").toUpperCase(),
            },
          };
        }
        if (input.actionType === "open_snowball_simulator") {
          return {
            emitted: true,
            uiAction: {
              type: "open_snowball_simulator",
              label: input.label,
              ticker: (input.ticker || "SCHD").toUpperCase(),
              yieldPct: input.yieldPct,
              divCagr: input.divCagr,
            },
          };
        }
        return {
          emitted: true,
          uiAction: {
            type: "suggest_watchlist_add",
            label: input.label,
            symbol: (input.ticker || input.symbolA || "").toUpperCase(),
          },
        };
      },
    }),
  };
}
