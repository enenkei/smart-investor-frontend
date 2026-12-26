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

const SUPER_INVESTOR_SEEDS = [
  { cik: "0001067983", display_name: "Warren Buffett (Berkshire Hathaway)", legal_name: "BERKSHIRE HATHAWAY INC", investor_type: "Value / Conglomerate" },
  { cik: "0001336528", display_name: "Bill Ackman (Pershing Square)", legal_name: "Pershing Square Capital Management, L.P.", investor_type: "Activist / Concentrated" },
  { cik: "0001649339", display_name: "Michael Burry (Scion Asset Mgmt)", legal_name: "Scion Asset Management, LLC", investor_type: "Contrarian / Deep Value" },
  { cik: "0001350694", display_name: "Ray Dalio (Bridgewater Associates)", legal_name: "Bridgewater Associates, LP", investor_type: "Global Macro" },
  { cik: "0001166559", display_name: "Bill & Melinda Gates Foundation", legal_name: "BILL & MELINDA GATES FOUNDATION TRUST", investor_type: "Endowment / Long-Term" },
  { cik: "0001536411", display_name: "Stanley Druckenmiller (Duquesne)", legal_name: "Duquesne Family Office LLC", investor_type: "Macro / Growth" },
  { cik: "0001061768", display_name: "Seth Klarman (Baupost Group)", legal_name: "BAUPOST GROUP LLC/MA", investor_type: "Deep Value" },
  { cik: "0001656456", display_name: "David Tepper (Appaloosa)", legal_name: "Appaloosa LP", investor_type: "Event-Driven / Value" },
  { cik: "0001541617", display_name: "Howard Marks (Oaktree Capital)", legal_name: "Oaktree Capital Management LP", investor_type: "Distressed / Value" },
  { cik: "0001037389", display_name: "Renaissance Technologies", legal_name: "RENAISSANCE TECHNOLOGIES LLC", investor_type: "Quantitative" },
  { cik: "0001697748", display_name: "Cathie Wood (ARK Invest)", legal_name: "ARK Investment Management LLC", investor_type: "Disruptive Growth" },
  { cik: "0001423053", display_name: "Ken Griffin (Citadel Advisors)", legal_name: "CITADEL ADVISORS LLC", investor_type: "Multi-Strategy" },
  { cik: "0001103804", display_name: "Terry Smith (Fundsmith)", legal_name: "Fundsmith LLP", investor_type: "Quality Compounders" },
  { cik: "0001766504", display_name: "Li Lu (Himalaya Capital)", legal_name: "Himalaya Capital Management LLC", investor_type: "Long-Term Value" },
  { cik: "0001510387", display_name: "Chase Coleman (Tiger Global)", legal_name: "TIGER GLOBAL MANAGEMENT LLC", investor_type: "Tech / Growth" },
] as const;

export async function seedInvestorDirectory() {
  try {
    const now = new Date();
    await db
      .insert(investorDirectory)
      .values(
        SUPER_INVESTOR_SEEDS.map((inv) => ({
          cik: inv.cik,
          display_name: inv.display_name,
          legal_name: inv.legal_name,
          investor_type: inv.investor_type,
          is_active: true,
          last_sync_date: now,
          updated_at: now,
        }))
      )
      .onConflictDoNothing({ target: investorDirectory.cik });

    return { success: true, count: SUPER_INVESTOR_SEEDS.length };
  } catch (error: any) {
    console.error("Error seeding investor_directory:", error);
    return { success: false, error: error.message };
  }
}

export async function getInvestors() {
  try {
    let rows = await db.query.investorDirectory.findMany({
      where: eq(investorDirectory.is_active, true),
      orderBy: [asc(investorDirectory.display_name)],
    });

    if (!rows || rows.length === 0) {
      await seedInvestorDirectory();
      rows = await db.query.investorDirectory.findMany({
        where: eq(investorDirectory.is_active, true),
        orderBy: [asc(investorDirectory.display_name)],
      });
    }

    return rows;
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
