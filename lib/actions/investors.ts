"use server";

import { db } from "@/lib/db";
import {
  etfMetadata,
  fundamentalScores,
  investorDirectory,
  portfolioHoldings,
  tickers,
} from "@/lib/db/schema";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";

export interface SuperInvestorConsensusItem {
  ticker: string;
  companyName: string;
  sector: string;
  holderCount: number;
  avgWeightPct: number;
  holders: string[];
}

export type HoldingActivityStatus = "New" | "Increased" | "Trimmed" | "Unchanged";

export interface EnrichedInvestorHolding {
  id: number;
  cik: string;
  ticker: string;
  companyName: string;
  sector: string;
  position_value: number | null;
  percent_of_portfolio: number | null;
  report_date: Date;
  prev_position_value: number | null;
  changePct: number | null;
  activityStatus: HoldingActivityStatus;
  isNewAddition: boolean;
}

export async function getInvestors() {
  try {
    return await db.query.investorDirectory.findMany({
      where: eq(investorDirectory.is_active, true),
      orderBy: [asc(investorDirectory.display_name)],
    });
  } catch (error) {
    console.error("Error fetching investors:", error);
    return [];
  }
}

export async function getInvestorHoldings(cik: string): Promise<EnrichedInvestorHolding[]> {
  try {
    // 1. Fetch only the latest 2 distinct report dates in SQL (instead of full 13F history)
    const recentDates = await db
      .selectDistinct({ report_date: portfolioHoldings.report_date })
      .from(portfolioHoldings)
      .where(eq(portfolioHoldings.cik, cik))
      .orderBy(desc(portfolioHoldings.report_date))
      .limit(2);

    if (recentDates.length === 0) return [];

    const latestDate = recentDates[0].report_date;
    const prevDate = recentDates[1]?.report_date ?? null;
    const targetDates = prevDate ? [latestDate, prevDate] : [latestDate];

    const holdingsRows = await db
      .select()
      .from(portfolioHoldings)
      .where(
        and(
          eq(portfolioHoldings.cik, cik),
          inArray(portfolioHoldings.report_date, targetDates)
        )
      )
      .orderBy(desc(portfolioHoldings.percent_of_portfolio));

    const latestIso = latestDate.toISOString();
    const prevIso = prevDate ? prevDate.toISOString() : null;

    const latestHoldings = holdingsRows.filter((h) => h.report_date.toISOString() === latestIso);
    const prevHoldingsMap = new Map(
      holdingsRows
        .filter((h) => prevIso && h.report_date.toISOString() === prevIso)
        .map((h) => [h.ticker.toUpperCase(), h])
    );

    const symbols = Array.from(new Set(latestHoldings.map((h) => h.ticker.toUpperCase())));

    // 2. Enrich with real sector (fundamental_scores -> etf_metadata) and company name
    const [stockMeta, etfMeta, tickerMeta] =
      symbols.length > 0
        ? await Promise.all([
            db
              .select({
                ticker: fundamentalScores.ticker,
                sector: fundamentalScores.sector,
                name: fundamentalScores.name,
              })
              .from(fundamentalScores)
              .where(inArray(fundamentalScores.ticker, symbols)),
            db
              .select({
                symbol: etfMetadata.symbol,
                assetClass: etfMetadata.asset_class,
                name: etfMetadata.etf_name,
              })
              .from(etfMetadata)
              .where(inArray(etfMetadata.symbol, symbols)),
            db
              .select({
                symbol: tickers.symbol,
                companyName: tickers.company_name,
              })
              .from(tickers)
              .where(inArray(tickers.symbol, symbols)),
          ])
        : [[], [], []];

    const stockSectorMap = new Map(stockMeta.map((s) => [s.ticker.toUpperCase(), s]));
    const etfSectorMap = new Map(etfMeta.map((e) => [e.symbol.toUpperCase(), e]));
    const tickerNameMap = new Map(tickerMeta.map((t) => [t.symbol.toUpperCase(), t.companyName]));

    return latestHoldings.map((h) => {
      const sym = h.ticker.toUpperCase();
      const stockInfo = stockSectorMap.get(sym);
      const etfInfo = etfSectorMap.get(sym);
      const sector = stockInfo?.sector || etfInfo?.assetClass || "Other";
      const companyName = stockInfo?.name || etfInfo?.name || tickerNameMap.get(sym) || h.ticker;

      const prev = prevHoldingsMap.get(sym);
      const currVal = h.position_value != null ? Number(h.position_value) : null;
      const prevVal = prev?.position_value != null ? Number(prev.position_value) : null;

      let activityStatus: HoldingActivityStatus = "Unchanged";
      let changePct: number | null = null;
      const isNewAddition = prevDate != null && !prev;

      if (isNewAddition) {
        activityStatus = "New";
      } else if (currVal != null && prevVal != null && prevVal > 0) {
        changePct = Number((((currVal - prevVal) / prevVal) * 100).toFixed(1));
        if (changePct > 2) activityStatus = "Increased";
        else if (changePct < -2) activityStatus = "Trimmed";
      }

      return {
        id: h.id,
        cik: h.cik,
        ticker: h.ticker,
        companyName,
        sector,
        position_value: currVal,
        percent_of_portfolio: h.percent_of_portfolio != null ? Number(h.percent_of_portfolio) : null,
        report_date: h.report_date,
        prev_position_value: prevVal,
        changePct,
        activityStatus,
        isNewAddition,
      };
    });
  } catch (error) {
    console.error("Error fetching investor holdings:", error);
    return [];
  }
}

export async function getSuperInvestorConsensus(limit: number = 8): Promise<SuperInvestorConsensusItem[]> {
  try {
    const query = sql`
      WITH latest_dates AS (
        SELECT cik, MAX(report_date) AS max_date
        FROM portfolio_holdings
        GROUP BY cik
      ),
      latest_positions AS (
        SELECT ph.ticker, ph.cik, ph.percent_of_portfolio,
               COALESCE(id.display_name, id.legal_name, ph.cik) AS investor_name
        FROM portfolio_holdings ph
        INNER JOIN latest_dates ld ON ph.cik = ld.cik AND ph.report_date = ld.max_date
        INNER JOIN investor_directory id ON id.cik = ph.cik AND id.is_active = true
      )
      SELECT
        UPPER(lp.ticker) AS ticker,
        COUNT(DISTINCT lp.cik)::int AS holder_count,
        ROUND(AVG(COALESCE(lp.percent_of_portfolio, 0))::numeric, 2) AS avg_weight_pct,
        ARRAY_AGG(DISTINCT lp.investor_name) AS holders,
        COALESCE(fs.name, em.etf_name, t.company_name, UPPER(lp.ticker)) AS company_name,
        COALESCE(fs.sector, em.asset_class, 'Other') AS sector
      FROM latest_positions lp
      LEFT JOIN fundamental_scores fs ON UPPER(fs.ticker) = UPPER(lp.ticker)
      LEFT JOIN etf_metadata em ON UPPER(em.symbol) = UPPER(lp.ticker)
      LEFT JOIN tickers t ON UPPER(t.symbol) = UPPER(lp.ticker)
      GROUP BY UPPER(lp.ticker), fs.name, em.etf_name, t.company_name, fs.sector, em.asset_class
      HAVING COUNT(DISTINCT lp.cik) >= 2
      ORDER BY holder_count DESC, avg_weight_pct DESC
      LIMIT ${limit}
    `;

    const { rows } = await db.execute(query);

    return (rows as any[]).map((r) => ({
      ticker: String(r.ticker),
      companyName: String(r.company_name || r.ticker),
      sector: String(r.sector || "Other"),
      holderCount: Number(r.holder_count || 0),
      avgWeightPct: Number(r.avg_weight_pct || 0),
      holders: Array.isArray(r.holders) ? r.holders.map(String) : [],
    }));
  } catch (error) {
    console.error("Error fetching super investor consensus:", error);
    return [];
  }
}
