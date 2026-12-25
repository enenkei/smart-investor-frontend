'use server'

import { db } from "@/lib/db";
import {
    marketNews,
    rssFeeds,
    rssItems,
    indexData,
    etfMetadata,
    etfCategories,
    etfCategoryMappings,
    fundamentalScores,
    watchlists,
} from "@/lib/db/schema";
import {
    eq,
    and,
    or,
    gte,
    lte,
    desc,
    inArray,
    ilike,
    isNotNull,
    exists,
    count,
    sql
} from "drizzle-orm";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import {
    NormalizedComparisonItem,
    normalizeComparisonStock,
    normalizeComparisonEtf,
    toNullableNumber,
} from "@/lib/mappers/asset-normalizer";

export const getMarketNews = async (page: number = 1, limit: number = 20, ticker?: string) => {
    try {
        const conditions = [];

        if (ticker) {
            conditions.push(sql`${marketNews.ticker_sentiment} @> ${JSON.stringify([{ ticker }])}::jsonb`);
        }

        const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
        const offset = (page - 1) * limit;

        const [news, [{ count: totalCount }]] = await Promise.all([
            db
                .select()
                .from(marketNews)
                .where(whereClause)
                .orderBy(desc(marketNews.time_published))
                .limit(limit)
                .offset(offset),
            db
                .select({ count: count() })
                .from(marketNews)
                .where(whereClause)
        ]);

        const total = Number(totalCount || 0);

        return {
            news,
            total,
            page,
            totalPages: Math.ceil(total / limit)
        };
    } catch (error) {
        console.error('Error fetching market news:', error);
        return { news: [], total: 0, page: 1, totalPages: 0 };
    }
}

export const getFeeds = async () => {
    try {
        const feeds = await db.query.rssFeeds.findMany();
        return feeds;
    } catch (error) {
        console.error('Error fetching feeds:', error);
        return [];
    }
}

export const getCommodities = async () => {
    try {
        const result = await db.query.commodities.findMany();
        return result;
    } catch (error) {
        console.error('Error fetching commodities:', error);
        return [];
    }
}

export const getMarketSentiment = async () => {
    try {
        const news = await db
            .select({
                overall_sentiment_score: marketNews.overall_sentiment_score
            })
            .from(marketNews)
            .orderBy(desc(marketNews.time_published))
            .limit(100);

        if (news.length === 0) return 0;

        const totalSentiment = news.reduce((acc, item) => {
            return acc + Number(item.overall_sentiment_score || 0);
        }, 0);

        return totalSentiment / news.length;
    } catch (error) {
        console.error('Error calculating market sentiment:', error);
        return 0;
    }
}

export const getBenchmarkData = async () => {
    try {
        const symbols = ['^GSPC', '^DJI', '^IXIC', '^RUT', '^VIX'];
        const data = await db.query.indexData.findMany({
            where: inArray(indexData.symbol, symbols)
        });
        return data;
    } catch (error) {
        console.error('Error fetching benchmark data:', error);
        return [];
    }
}

export const getMacroData = async () => {
    try {
        const [indicators, commodityData] = await Promise.all([
            db.query.economicIndicators.findMany(),
            db.query.commodities.findMany()
        ]);
        return {
            indicators: indicators.map(i => ({ ...i, data: typeof i.data === 'string' ? JSON.parse(i.data) : i.data })),
            commodities: commodityData.map(c => ({ ...c, data: typeof c.data === 'string' ? JSON.parse(c.data) : c.data }))
        };
    } catch (error) {
        console.error('Error fetching macro data:', error);
        return { indicators: [], commodities: [] };
    }
}

export const getRSSFeeds = async () => {
    try {
        const feeds = await db
            .select({
                id: rssFeeds.id,
                name: rssFeeds.name,
                url: rssFeeds.url,
                is_active: rssFeeds.is_active,
                last_updated: rssFeeds.last_updated
            })
            .from(rssFeeds);

        return feeds;
    } catch (error) {
        console.error('Error fetching RSS feeds:', error);
        return [];
    }
}

export const getRSSItems = async (feedId: number) => {
    try {
        const items = await db.query.rssItems.findMany({
            where: eq(rssItems.feed_id, feedId),
            orderBy: [desc(rssItems.published_at)],
            limit: 20
        });
        return items;
    } catch (error) {
        console.error(`Error fetching RSS items for feed ${feedId}:`, error);
        return [];
    }
}

export type SortDirection = "asc" | "desc";

export type EtfSortField =
    | "symbol"
    | "etf_name"
    | "total_assets"
    | "expense_ratio"
    | "annual_dividend_yield_pct"
    | "previous_closing_price"
    | "ytd_price_change"
    | "one_year_perf"
    | "rsi"
    | "beta"
    | "pe_ratio";

export type StockSortField =
    | "ticker"
    | "name"
    | "quality_score"
    | "adaptive_total_score"
    | "current_price"
    | "pe_ratio"
    | "fcf_yield"
    | "dividend_yield"
    | "dividend_cagr_5y"
    | "payout_ratio"
    | "de_ratio"
    | "rsi"
    | "beta"
    | "total_return"
    | "market_cap";

export interface EtfScreenerAggregates {
    total: number;
    topYield: { symbol: string; value: number } | null;
    lowestExpense: { symbol: string; value: number } | null;
    oversoldCount: number;
    avgYield: number;
}

export interface StockScreenerAggregates {
    total: number;
    topQuality: { symbol: string; value: number } | null;
    lowestPe: { symbol: string; value: number } | null;
    oversoldCount: number;
    doubleGreenCount: number;
    avgQuality: number;
}

const ETF_SORT_COLUMNS = {
    symbol: etfMetadata.symbol,
    etf_name: etfMetadata.etf_name,
    total_assets: etfMetadata.total_assets,
    expense_ratio: etfMetadata.expense_ratio,
    annual_dividend_yield_pct: etfMetadata.annual_dividend_yield_pct,
    previous_closing_price: etfMetadata.previous_closing_price,
    ytd_price_change: etfMetadata.ytd_price_change,
    one_year_perf: etfMetadata.one_year_perf,
    rsi: etfMetadata.rsi,
    beta: etfMetadata.beta,
    pe_ratio: etfMetadata.pe_ratio,
} as const;

const STOCK_SORT_COLUMNS = {
    ticker: fundamentalScores.ticker,
    name: fundamentalScores.name,
    quality_score: fundamentalScores.quality_score,
    adaptive_total_score: fundamentalScores.adaptive_total_score,
    current_price: fundamentalScores.current_price,
    pe_ratio: fundamentalScores.pe_ratio,
    fcf_yield: fundamentalScores.fcf_yield,
    dividend_yield: fundamentalScores.dividend_yield,
    dividend_cagr_5y: fundamentalScores.dividend_cagr_5y,
    payout_ratio: fundamentalScores.payout_ratio,
    de_ratio: fundamentalScores.de_ratio,
    rsi: fundamentalScores.rsi,
    beta: fundamentalScores.beta,
    total_return: fundamentalScores.total_return,
    market_cap: fundamentalScores.market_cap,
} as const;

export const getETFs = async (params: {
    page?: number;
    limit?: number;
    search?: string;
    sector?: string;
    minYield?: number;
    maxRsi?: number;
    maxExpense?: number;
    assetClasses?: string[];
    dividendRating?: string;
    expensesRating?: string;
    volatilityRating?: string;
    liquidityRating?: string;
    minAssets?: number;
    rsiMode?: string;
    beta?: string;
    isLeveraged?: boolean;
    isInverse?: boolean;
    sortBy?: EtfSortField;
    sortDir?: SortDirection;
    includeAggregates?: boolean;
}) => {
    const {
        page = 1,
        limit = 20,
        search,
        sector,
        minYield,
        maxRsi,
        maxExpense,
        assetClasses,
        dividendRating,
        expensesRating,
        volatilityRating,
        liquidityRating,
        minAssets,
        rsiMode,
        beta,
        isLeveraged,
        isInverse,
        sortBy,
        sortDir = "desc",
        includeAggregates = true,
    } = params;

    try {
        const conditions = [];

        const searchTokens = search ? search.split(',').map(s => s.trim()).filter(Boolean) : [];
        if (searchTokens.length > 1) {
            conditions.push(
                or(
                    inArray(etfMetadata.symbol, searchTokens.map(t => t.toUpperCase())),
                    ...searchTokens.map(t => ilike(etfMetadata.symbol, `%${t}%`)),
                    ...searchTokens.map(t => ilike(etfMetadata.etf_name, `%${t}%`))
                )
            );
        } else if (searchTokens.length === 1) {
            conditions.push(
                or(
                    ilike(etfMetadata.symbol, `%${searchTokens[0]}%`),
                    ilike(etfMetadata.etf_name, `%${searchTokens[0]}%`)
                )
            );
        }

        if (sector && sector !== 'All') {
            const catExists = exists(
                db
                    .select({ one: sql`1` })
                    .from(etfCategoryMappings)
                    .innerJoin(etfCategories, eq(etfCategoryMappings.category_id, etfCategories.id))
                    .where(
                        and(
                            eq(etfCategoryMappings.symbol, etfMetadata.symbol),
                            or(
                                eq(etfCategories.name, sector),
                                eq(etfCategories.slug, sector)
                            )
                        )
                    )
            );

            conditions.push(
                or(
                    catExists,
                    eq(etfMetadata.asset_class, sector),
                    eq(etfMetadata.etf_database_category, sector)
                )
            );
        }

        if (minYield !== undefined && minYield > 0) {
            const threshold = minYield > 1 ? minYield / 100 : minYield;
            conditions.push(gte(etfMetadata.annual_dividend_yield_pct, threshold));
        }

        if (maxRsi !== undefined && maxRsi < 100) {
            conditions.push(lte(etfMetadata.rsi, maxRsi));
        }

        if (maxExpense !== undefined && maxExpense > 0) {
            conditions.push(lte(etfMetadata.expense_ratio, maxExpense / 100));
        }

        if (minAssets !== undefined && minAssets > 0) {
            conditions.push(gte(etfMetadata.total_assets, minAssets));
        }

        if (assetClasses && assetClasses.length > 0) {
            conditions.push(inArray(etfMetadata.asset_class, assetClasses));
        }

        if (dividendRating && dividendRating !== 'All') {
            conditions.push(ilike(etfMetadata.dividend_rating, `${dividendRating}%`));
        }

        if (expensesRating && expensesRating !== 'All') {
            conditions.push(ilike(etfMetadata.expenses_rating, `${expensesRating}%`));
        }

        if (volatilityRating && volatilityRating !== 'All') {
            conditions.push(ilike(etfMetadata.volatility_rating, `${volatilityRating}%`));
        }

        if (liquidityRating && liquidityRating !== 'All') {
            conditions.push(ilike(etfMetadata.liquidity_rating, `${liquidityRating}%`));
        }

        if (isLeveraged !== undefined) {
            conditions.push(eq(etfMetadata.is_leveraged, isLeveraged));
        }

        if (isInverse !== undefined) {
            conditions.push(eq(etfMetadata.is_inverse, isInverse));
        }

        if (rsiMode === 'oversold') {
            conditions.push(lte(etfMetadata.rsi, 35));
        } else if (rsiMode === 'neutral') {
            conditions.push(and(gte(etfMetadata.rsi, 35), lte(etfMetadata.rsi, 65)));
        } else if (rsiMode === 'overbought') {
            conditions.push(gte(etfMetadata.rsi, 65));
        }

        if (beta === 'low') {
            conditions.push(lte(etfMetadata.beta, 0.8));
        } else if (beta === 'moderate') {
            conditions.push(and(gte(etfMetadata.beta, 0.8), lte(etfMetadata.beta, 1.2)));
        } else if (beta === 'high') {
            conditions.push(gte(etfMetadata.beta, 1.2));
        }

        const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
        const effectiveLimit = Math.max(limit, searchTokens.length);
        const offset = (page - 1) * effectiveLimit;

        const sortColumn = sortBy ? ETF_SORT_COLUMNS[sortBy] : etfMetadata.total_assets;
        const primarySortExpr =
            sortDir === "asc"
                ? sql`${sortColumn} ASC NULLS LAST`
                : sql`${sortColumn} DESC NULLS LAST`;

        const orderClause = searchTokens.length > 1
            ? [
                sql`CASE 
                    WHEN UPPER(${etfMetadata.symbol}) IN (${sql.join(searchTokens.map(t => sql`UPPER(${t})`), sql`, `)}) THEN 0
                    ELSE 1 
                END`,
                primarySortExpr
              ]
            : (searchTokens.length === 1
                ? [
                    sql`CASE 
                        WHEN UPPER(${etfMetadata.symbol}) = UPPER(${searchTokens[0]}) THEN 0
                        WHEN UPPER(${etfMetadata.symbol}) LIKE UPPER(${searchTokens[0] + '%'}) THEN 1
                        ELSE 2 
                    END`,
                    primarySortExpr
                  ]
                : [primarySortExpr]);

        const pageQuery = db
            .select({
                id: etfMetadata.id,
                symbol: etfMetadata.symbol,
                etf_name: etfMetadata.etf_name,
                asset_class: etfMetadata.asset_class,
                etf_database_category: etfMetadata.etf_database_category,
                total_assets: etfMetadata.total_assets,
                avg_daily_volume: etfMetadata.avg_daily_volume,
                previous_closing_price: etfMetadata.previous_closing_price,
                ytd_price_change: etfMetadata.ytd_price_change,
                one_day_change: etfMetadata.one_day_change,
                one_week_perf: etfMetadata.one_week_perf,
                one_month_perf: etfMetadata.one_month_perf,
                one_year_perf: etfMetadata.one_year_perf,
                three_year_perf: etfMetadata.three_year_perf,
                five_year_perf: etfMetadata.five_year_perf,
                is_inverse: etfMetadata.is_inverse,
                is_leveraged: etfMetadata.is_leveraged,
                expense_ratio: etfMetadata.expense_ratio,
                num_of_holdings: etfMetadata.num_of_holdings,
                pct_in_top_10: etfMetadata.pct_in_top_10,
                annual_dividend_rate: etfMetadata.annual_dividend_rate,
                annual_dividend_yield_pct: etfMetadata.annual_dividend_yield_pct,
                pe_ratio: etfMetadata.pe_ratio,
                beta: etfMetadata.beta,
                rsi: etfMetadata.rsi,
                tax_form: etfMetadata.tax_form,
                liquidity_rating: etfMetadata.liquidity_rating,
                expenses_rating: etfMetadata.expenses_rating,
                returns_rating: etfMetadata.returns_rating,
                volatility_rating: etfMetadata.volatility_rating,
                dividend_rating: etfMetadata.dividend_rating,
                concentration_rating: etfMetadata.concentration_rating,
                updated_at: etfMetadata.updated_at,
                _totalCount: sql<number>`COUNT(*) OVER()`,
            })
            .from(etfMetadata)
            .where(whereClause)
            .orderBy(...orderClause)
            .limit(effectiveLimit)
            .offset(offset);

        const aggregatesQuery = includeAggregates
            ? Promise.all([
                db
                    .select({
                        total: count(),
                        oversoldCount: sql<number>`COUNT(*) FILTER (WHERE ${etfMetadata.rsi} < 35)`,
                        avgYield: sql<number>`COALESCE(AVG(${etfMetadata.annual_dividend_yield_pct}), 0)`,
                    })
                    .from(etfMetadata)
                    .where(whereClause),
                db
                    .select({
                        symbol: etfMetadata.symbol,
                        value: etfMetadata.annual_dividend_yield_pct,
                    })
                    .from(etfMetadata)
                    .where(and(whereClause, isNotNull(etfMetadata.annual_dividend_yield_pct)))
                    .orderBy(sql`${etfMetadata.annual_dividend_yield_pct} DESC NULLS LAST`)
                    .limit(1),
                db
                    .select({
                        symbol: etfMetadata.symbol,
                        value: etfMetadata.expense_ratio,
                    })
                    .from(etfMetadata)
                    .where(and(whereClause, isNotNull(etfMetadata.expense_ratio), gte(etfMetadata.expense_ratio, 0)))
                    .orderBy(sql`${etfMetadata.expense_ratio} ASC NULLS LAST`)
                    .limit(1),
            ])
            : Promise.resolve(null);

        const [etfRows, aggResult] = await Promise.all([pageQuery, aggregatesQuery]);

        const totalFromWindow = etfRows.length > 0 ? Number(etfRows[0]._totalCount || 0) : null;
        const total = totalFromWindow ?? (aggResult ? Number(aggResult[0][0]?.total || 0) : 0);

        const aggregates: EtfScreenerAggregates | undefined = aggResult
            ? {
                total,
                oversoldCount: Number(aggResult[0][0]?.oversoldCount || 0),
                avgYield: Number(aggResult[0][0]?.avgYield || 0),
                topYield: aggResult[1][0]?.value != null
                    ? { symbol: aggResult[1][0].symbol, value: Number(aggResult[1][0].value) }
                    : null,
                lowestExpense: aggResult[2][0]?.value != null
                    ? { symbol: aggResult[2][0].symbol, value: Number(aggResult[2][0].value) }
                    : null,
            }
            : undefined;

        const serializedEtfs = etfRows.map(({ _totalCount, ...etf }) => ({
            ...etf,
            sector: (etf.etf_database_category && etf.etf_database_category !== 'NaN')
                ? etf.etf_database_category
                : (etf.asset_class && etf.asset_class !== 'NaN' ? etf.asset_class : 'General'),
        }));

        return {
            etfs: serializedEtfs,
            total,
            page,
            totalPages: Math.ceil(total / effectiveLimit),
            aggregates,
        };
    } catch (error) {
        console.error('Error fetching ETFs:', error);
        return { etfs: [], total: 0, page: 1, totalPages: 0, aggregates: undefined };
    }
}

export const getETFSectors = async () => {
    try {
        const [categories, assetClasses, dbCategories] = await Promise.all([
            db
                .selectDistinct({ name: etfCategories.name })
                .from(etfCategories)
                .innerJoin(etfCategoryMappings, eq(etfCategories.id, etfCategoryMappings.category_id)),
            db
                .selectDistinct({ asset_class: etfMetadata.asset_class })
                .from(etfMetadata)
                .where(isNotNull(etfMetadata.asset_class)),
            db
                .selectDistinct({ cat: etfMetadata.etf_database_category })
                .from(etfMetadata)
                .where(isNotNull(etfMetadata.etf_database_category)),
        ]);

        const uniqueSectors = new Set<string>();
        categories.forEach(c => c.name && uniqueSectors.add(c.name.trim()));
        assetClasses.forEach(a => a.asset_class && a.asset_class !== 'NaN' && uniqueSectors.add(a.asset_class.trim()));
        dbCategories.forEach(d => d.cat && d.cat !== 'NaN' && uniqueSectors.add(d.cat.trim()));

        return Array.from(uniqueSectors).sort((a, b) => a.localeCompare(b));
    } catch (error) {
        console.error('Error fetching ETF sectors:', error);
        return [];
    }
}

export const getStocks = async (params: {
    page?: number;
    limit?: number;
    search?: string;
    sector?: string;
    minYield?: number;
    minCagr?: number;
    maxPayout?: number;
    maxPe?: number;
    minFcfYield?: number;
    maxRsi?: number;
    maxDe?: number;
    minQuality?: number;
    minMargin?: number;
    beta?: string;
    rsiMode?: string;
    sortBy?: StockSortField;
    sortDir?: SortDirection;
    includePriceHistory?: boolean;
    includeAggregates?: boolean;
}) => {
    const {
        page = 1,
        limit = 10,
        search,
        sector,
        minYield,
        minCagr,
        maxPayout,
        maxPe,
        minFcfYield,
        maxRsi,
        maxDe,
        minQuality,
        minMargin,
        beta,
        rsiMode,
        sortBy,
        sortDir = "desc",
        includePriceHistory = true,
        includeAggregates = true,
    } = params;

    try {
        const conditions = [];

        // Always exclude empty/unpopulated ghost records
        conditions.push(isNotNull(fundamentalScores.name));

        const searchTokens = search ? search.split(',').map(s => s.trim()).filter(Boolean) : [];
        if (searchTokens.length > 1) {
            conditions.push(
                or(
                    inArray(fundamentalScores.ticker, searchTokens.map(t => t.toUpperCase())),
                    ...searchTokens.map(t => ilike(fundamentalScores.ticker, `%${t}%`)),
                    ...searchTokens.map(t => ilike(fundamentalScores.name, `%${t}%`))
                )
            );
        } else if (searchTokens.length === 1) {
            conditions.push(
                or(
                    ilike(fundamentalScores.ticker, `%${searchTokens[0]}%`),
                    ilike(fundamentalScores.name, `%${searchTokens[0]}%`)
                )
            );
        }

        if (sector && sector !== 'All') {
            conditions.push(eq(fundamentalScores.sector, sector));
        }

        if (minYield !== undefined && minYield > 0) {
            conditions.push(gte(fundamentalScores.dividend_yield, minYield));
        }

        if (minCagr !== undefined && minCagr > 0) {
            conditions.push(gte(fundamentalScores.dividend_cagr_5y, minCagr));
        }

        if (maxPayout !== undefined && maxPayout < 100) {
            conditions.push(lte(fundamentalScores.payout_ratio, maxPayout));
        }

        if (maxPe !== undefined && maxPe > 0 && maxPe < 200) {
            conditions.push(lte(fundamentalScores.pe_ratio, maxPe));
        }

        if (minFcfYield !== undefined && minFcfYield > 0) {
            conditions.push(gte(fundamentalScores.fcf_yield, minFcfYield));
        }

        if (maxRsi !== undefined && maxRsi < 100) {
            conditions.push(lte(fundamentalScores.rsi, maxRsi));
        }

        if (maxDe !== undefined && maxDe > 0) {
            conditions.push(lte(fundamentalScores.de_ratio, maxDe));
        }

        if (minQuality !== undefined && minQuality > 0) {
            const threshold = minQuality > 1 ? minQuality / 100 : minQuality;
            conditions.push(gte(fundamentalScores.quality_score, threshold));
        }

        if (minMargin !== undefined && minMargin > 0) {
            conditions.push(gte(fundamentalScores.operating_margins, minMargin));
        }

        if (beta === 'low') {
            conditions.push(lte(fundamentalScores.beta, 0.8));
        } else if (beta === 'moderate') {
            conditions.push(and(gte(fundamentalScores.beta, 0.8), lte(fundamentalScores.beta, 1.2)));
        } else if (beta === 'high') {
            conditions.push(gte(fundamentalScores.beta, 1.2));
        }

        if (rsiMode === 'oversold') {
            conditions.push(lte(fundamentalScores.rsi, 35));
        } else if (rsiMode === 'neutral') {
            conditions.push(and(gte(fundamentalScores.rsi, 35), lte(fundamentalScores.rsi, 65)));
        } else if (rsiMode === 'overbought') {
            conditions.push(gte(fundamentalScores.rsi, 65));
        }

        const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
        const effectiveLimit = Math.max(limit, searchTokens.length);
        const offset = (page - 1) * effectiveLimit;

        const sortColumn = sortBy ? STOCK_SORT_COLUMNS[sortBy] : fundamentalScores.quality_score;
        const primarySortExpr =
            sortDir === "asc"
                ? sql`${sortColumn} ASC NULLS LAST`
                : sql`${sortColumn} DESC NULLS LAST`;

        const orderClause = searchTokens.length > 1
            ? [
                sql`CASE 
                    WHEN UPPER(${fundamentalScores.ticker}) IN (${sql.join(searchTokens.map(t => sql`UPPER(${t})`), sql`, `)}) THEN 0
                    ELSE 1 
                END`,
                primarySortExpr
              ]
            : (searchTokens.length === 1
                ? [
                    sql`CASE 
                        WHEN UPPER(${fundamentalScores.ticker}) = UPPER(${searchTokens[0]}) THEN 0
                        WHEN UPPER(${fundamentalScores.ticker}) LIKE UPPER(${searchTokens[0] + '%'}) THEN 1
                        ELSE 2 
                    END`,
                    primarySortExpr
                  ]
                : [primarySortExpr]);

        const baseSelection = {
            ticker: fundamentalScores.ticker,
            name: fundamentalScores.name,
            sector: fundamentalScores.sector,
            pe_ratio: fundamentalScores.pe_ratio,
            revenue_growth: fundamentalScores.revenue_growth,
            dividend_yield: fundamentalScores.dividend_yield,
            payout_ratio: fundamentalScores.payout_ratio,
            beta: fundamentalScores.beta,
            market_cap: fundamentalScores.market_cap,
            roe: fundamentalScores.roe,
            de_ratio: fundamentalScores.de_ratio,
            dividend_cagr_5y: fundamentalScores.dividend_cagr_5y,
            eps_growth_5y: fundamentalScores.eps_growth_5y,
            operating_margins: fundamentalScores.operating_margins,
            current_ratio: fundamentalScores.current_ratio,
            total_return: fundamentalScores.total_return,
            fcf_yield: fundamentalScores.fcf_yield,
            quality_metric: fundamentalScores.quality_metric,
            safety_metric: fundamentalScores.safety_metric,
            growth_score: fundamentalScores.growth_score,
            income_score: fundamentalScores.income_score,
            quality_score: fundamentalScores.quality_score,
            dividend_growth_score: fundamentalScores.dividend_growth_score,
            rsi: fundamentalScores.rsi,
            adaptive_total_score: fundamentalScores.adaptive_total_score,
            updated_at: fundamentalScores.updated_at,
            current_price: fundamentalScores.current_price,
            prev_close: fundamentalScores.prev_close,
            one_day_change: fundamentalScores.one_day_change,
            _totalCount: sql<number>`COUNT(*) OVER()`,
        };

        const pageQuery = includePriceHistory
            ? db
                .select({
                    ...baseSelection,
                    price_history: fundamentalScores.price_history,
                })
                .from(fundamentalScores)
                .where(whereClause)
                .orderBy(...orderClause)
                .limit(effectiveLimit)
                .offset(offset)
            : db
                .select(baseSelection)
                .from(fundamentalScores)
                .where(whereClause)
                .orderBy(...orderClause)
                .limit(effectiveLimit)
                .offset(offset);

        const aggregatesQuery = includeAggregates
            ? Promise.all([
                db
                    .select({
                        total: count(),
                        oversoldCount: sql<number>`COUNT(*) FILTER (WHERE ${fundamentalScores.rsi} < 35)`,
                        doubleGreenCount: sql<number>`COUNT(*) FILTER (WHERE ${fundamentalScores.quality_score} > 80 AND ${fundamentalScores.rsi} < 35)`,
                        avgQuality: sql<number>`COALESCE(AVG(${fundamentalScores.quality_score}), 0)`,
                    })
                    .from(fundamentalScores)
                    .where(whereClause),
                db
                    .select({
                        symbol: fundamentalScores.ticker,
                        value: fundamentalScores.quality_score,
                    })
                    .from(fundamentalScores)
                    .where(and(whereClause, isNotNull(fundamentalScores.quality_score)))
                    .orderBy(sql`${fundamentalScores.quality_score} DESC NULLS LAST`)
                    .limit(1),
                db
                    .select({
                        symbol: fundamentalScores.ticker,
                        value: fundamentalScores.pe_ratio,
                    })
                    .from(fundamentalScores)
                    .where(and(whereClause, isNotNull(fundamentalScores.pe_ratio), gte(fundamentalScores.pe_ratio, 0.01)))
                    .orderBy(sql`${fundamentalScores.pe_ratio} ASC NULLS LAST`)
                    .limit(1),
            ])
            : Promise.resolve(null);

        const [stockRows, aggResult] = await Promise.all([pageQuery, aggregatesQuery]);

        const totalFromWindow = stockRows.length > 0 ? Number(stockRows[0]._totalCount || 0) : null;
        const total = totalFromWindow ?? (aggResult ? Number(aggResult[0][0]?.total || 0) : 0);

        const aggregates: StockScreenerAggregates | undefined = aggResult
            ? {
                total,
                oversoldCount: Number(aggResult[0][0]?.oversoldCount || 0),
                doubleGreenCount: Number(aggResult[0][0]?.doubleGreenCount || 0),
                avgQuality: Number(aggResult[0][0]?.avgQuality || 0),
                topQuality: aggResult[1][0]?.value != null
                    ? { symbol: aggResult[1][0].symbol, value: Number(aggResult[1][0].value) }
                    : null,
                lowestPe: aggResult[2][0]?.value != null
                    ? { symbol: aggResult[2][0].symbol, value: Number(aggResult[2][0].value) }
                    : null,
            }
            : undefined;

        const serializedStocks = stockRows.map(({ _totalCount, ...stock }) => ({
            ...stock,
            operating_margins: toNullableNumber(stock.operating_margins),
            quality_metric: toNullableNumber(stock.quality_metric),
        }));

        return {
            stocks: serializedStocks,
            total,
            page,
            totalPages: Math.ceil(total / effectiveLimit),
            aggregates,
        };
    } catch (error) {
        console.error('Error fetching stocks:', error);
        return { stocks: [], total: 0, page: 1, totalPages: 0, aggregates: undefined };
    }
}

export const getStocksSectors = async () => {
    try {
        const sectors = await db
            .selectDistinct({ sector: fundamentalScores.sector })
            .from(fundamentalScores)
            .where(isNotNull(fundamentalScores.sector));
        return sectors
            .map(s => s.sector as string)
            .filter(Boolean)
            .sort();
    } catch (error) {
        console.error('Error fetching S&P 500 sectors:', error);
        return [];
    }
}

export const getWatchlist = async () => {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user) return [];

        const userId = Number((session.user as any).id);

        const query = sql`
            WITH RawWatchlist AS (
                SELECT 
                    w.id,
                    w.symbol, 
                    f.sector, 
                    f.current_price as "currentPrice", 
                    f.dividend_yield as "dividendYield",
                    'Stock' as type,
                    w.added_at
                FROM watchlists w 
                JOIN fundamental_scores f ON w.symbol = f.ticker
                WHERE w.owner_id = ${userId}
                
                UNION ALL
                
                SELECT 
                    w.id,
                    w.symbol, 
                    COALESCE(e.asset_class, 'ETF') as sector, 
                    e.previous_closing_price as "currentPrice", 
                    e.annual_dividend_yield_pct/100 as "dividendYield",
                    'ETF' as type,
                    w.added_at
                FROM watchlists w 
                JOIN etf_metadata e ON w.symbol = e.symbol
                WHERE w.owner_id = ${userId}
            )
            SELECT DISTINCT ON (symbol) * 
            FROM RawWatchlist 
            ORDER BY symbol, added_at DESC
        `;

        const { rows } = await db.execute(query);

        const result = (rows as any[]).map(item => ({
            ...item,
            currentPrice: item.currentPrice ? Number(item.currentPrice) : null,
            dividendYield: item.dividendYield ? Number(item.dividendYield) : null,
        })).sort((a, b) => new Date(b.added_at).getTime() - new Date(a.added_at).getTime());

        return result;
    } catch (error) {
        console.error('Error fetching watchlist:', error);
        return [];
    }
}

export const addToWatchlist = async (symbol: string) => {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user) throw new Error("Unauthorized");

        const userId = Number((session.user as any).id);
        const userName = session.user.name;

        const [asset] = await db
            .insert(watchlists)
            .values({
                symbol: symbol.toUpperCase(),
                owner_id: userId,
                owner_name: userName,
                added_at: new Date()
            })
            .onConflictDoUpdate({
                target: [watchlists.owner_id, watchlists.symbol],
                set: {
                    symbol: symbol.toUpperCase(),
                    owner_name: userName,
                    added_at: new Date()
                }
            })
            .returning();

        return { success: true, asset };
    } catch (error) {
        console.error('Error adding to watchlist:', error);
        return { success: false, error: (error as Error).message };
    }
}

export const removeFromWatchlist = async (symbol: string) => {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user) throw new Error("Unauthorized");

        const userId = Number((session.user as any).id);

        await db
            .delete(watchlists)
            .where(
                and(
                    eq(watchlists.owner_id, userId),
                    eq(watchlists.symbol, symbol)
                )
            );

        return { success: true };
    } catch (error) {
        console.error('Error removing from watchlist:', error);
        return { success: false, error: (error as Error).message };
    }
}

export type ComparisonItem = NormalizedComparisonItem;

export const getTickerForComparison = async (symbol: string): Promise<ComparisonItem | null> => {
    if (!symbol) return null;
    const cleanSym = symbol.trim().toUpperCase();
    try {
        const stocks = await db
            .select()
            .from(fundamentalScores)
            .where(eq(fundamentalScores.ticker, cleanSym))
            .limit(1);

        if (stocks.length > 0) {
            return normalizeComparisonStock(stocks[0]);
        }

        const etfs = await db
            .select()
            .from(etfMetadata)
            .where(eq(etfMetadata.symbol, cleanSym))
            .limit(1);

        if (etfs.length > 0) {
            return normalizeComparisonEtf(etfs[0]);
        }

        return null;
    } catch (error) {
        console.error("Error fetching ticker for comparison:", error);
        return null;
    }
};

export const searchTickersForComparison = async (
    query: string,
    filterType?: 'STOCK' | 'ETF' | 'ALL'
): Promise<{ symbol: string; name: string; type: 'STOCK' | 'ETF'; sector: string }[]> => {
    if (!query || query.trim().length === 0) return [];
    const q = query.trim();
    const qUpper = q.toUpperCase();

    try {
        const fetchStocks = filterType !== 'ETF';
        const fetchEtfs = filterType !== 'STOCK';

        const [stocks, etfs] = await Promise.all([
            fetchStocks
                ? db
                    .select({
                        symbol: fundamentalScores.ticker,
                        name: fundamentalScores.name,
                        sector: fundamentalScores.sector,
                        marketCap: fundamentalScores.market_cap,
                    })
                    .from(fundamentalScores)
                    .where(
                        or(
                            ilike(fundamentalScores.ticker, `${q}%`),
                            ilike(fundamentalScores.ticker, `%${q}%`),
                            and(
                                isNotNull(fundamentalScores.name),
                                or(
                                    ilike(fundamentalScores.name, `${q}%`),
                                    ilike(fundamentalScores.name, `% ${q}%`)
                                )
                            )
                        )
                    )
                    .orderBy(
                        sql`CASE 
                            WHEN UPPER(${fundamentalScores.ticker}) = ${qUpper} THEN 0 
                            WHEN UPPER(${fundamentalScores.ticker}) LIKE ${qUpper + '%'} THEN 1 
                            WHEN UPPER(${fundamentalScores.ticker}) LIKE ${'%' + qUpper + '%'} THEN 2
                            WHEN UPPER(COALESCE(${fundamentalScores.name}, '')) LIKE ${qUpper + '%'} THEN 3
                            ELSE 4 
                        END`,
                        sql`${fundamentalScores.market_cap} DESC NULLS LAST`
                    )
                    .limit(8)
                : Promise.resolve([]),
            fetchEtfs
                ? db
                    .select({
                        symbol: etfMetadata.symbol,
                        name: etfMetadata.etf_name,
                        sector: etfMetadata.asset_class,
                        totalAssets: etfMetadata.total_assets,
                    })
                    .from(etfMetadata)
                    .where(
                        or(
                            ilike(etfMetadata.symbol, `${q}%`),
                            ilike(etfMetadata.symbol, `%${q}%`),
                            ilike(etfMetadata.etf_name, `${q}%`),
                            ilike(etfMetadata.etf_name, `% ${q}%`)
                        )
                    )
                    .orderBy(
                        sql`CASE 
                            WHEN UPPER(${etfMetadata.symbol}) = ${qUpper} THEN 0 
                            WHEN UPPER(${etfMetadata.symbol}) LIKE ${qUpper + '%'} THEN 1 
                            WHEN UPPER(${etfMetadata.symbol}) LIKE ${'%' + qUpper + '%'} THEN 2
                            WHEN UPPER(${etfMetadata.etf_name}) LIKE ${qUpper + '%'} THEN 3
                            ELSE 4 
                        END`,
                        sql`${etfMetadata.total_assets} DESC NULLS LAST`
                    )
                    .limit(8)
                : Promise.resolve([]),
        ]);

        const rankItem = (symbol: string, name: string) => {
            const symUp = symbol.toUpperCase();
            const nameUp = name.toUpperCase();
            if (symUp === qUpper) return 0;
            if (symUp.startsWith(qUpper)) return 1;
            if (symUp.includes(qUpper)) return 2;
            if (nameUp.startsWith(qUpper)) return 3;
            return 4;
        };

        const merged = [
            ...stocks.map(s => ({
                symbol: s.symbol,
                name: s.name || s.symbol,
                type: 'STOCK' as const,
                sector: s.sector || '',
                _rank: rankItem(s.symbol, s.name || ''),
                _size: Number(s.marketCap || 0),
            })),
            ...etfs.map(e => ({
                symbol: e.symbol,
                name: e.name || e.symbol,
                type: 'ETF' as const,
                sector: e.sector || '',
                _rank: rankItem(e.symbol, e.name || ''),
                _size: Number(e.totalAssets || 0),
            })),
        ];

        merged.sort((a, b) => a._rank - b._rank || b._size - a._size);

        return merged.slice(0, 10).map(({ _rank, _size, ...rest }) => rest);
    } catch (error) {
        console.error("Error searching tickers for comparison:", error);
        return [];
    }
};

export interface EtfAuditItem {
    symbol: string;
    name: string;
    assetClass: string;
    category: string;
    expenseRatio: number | null;
    totalAssets: number | null;
    numOfHoldings: number | null;
    pctInTop10: number | null;
    peRatio: number | null;
    annualDividendYield: number | null;
    beta: number | null;
    weight: number;
}

export const getMultipleEtfsForAudit = async (symbols: string[]): Promise<EtfAuditItem[]> => {
    if (!symbols || symbols.length === 0) return [];
    const cleanSyms = symbols.map(s => s.trim().toUpperCase());
    try {
        const etfs = await db
            .select()
            .from(etfMetadata)
            .where(inArray(etfMetadata.symbol, cleanSyms));

        if (etfs.length === 0) return [];
        const equalWeight = Number((100 / etfs.length).toFixed(1));

        return etfs.map(e => ({
            symbol: e.symbol,
            name: e.etf_name || '',
            assetClass: e.asset_class || 'Equity',
            category: e.etf_database_category || e.asset_class || 'ETF',
            expenseRatio: e.expense_ratio ? Number(e.expense_ratio) : null,
            totalAssets: e.total_assets ? Number(e.total_assets) : null,
            numOfHoldings: e.num_of_holdings ? Number(e.num_of_holdings) : null,
            pctInTop10: e.pct_in_top_10 ? Number(e.pct_in_top_10) : null,
            peRatio: e.pe_ratio ? Number(e.pe_ratio) : null,
            annualDividendYield: e.annual_dividend_yield_pct ? Number(e.annual_dividend_yield_pct) : null,
            beta: e.beta ? Number(e.beta) : null,
            weight: equalWeight,
        }));
    } catch (error) {
        console.error("Error fetching multiple ETFs for audit:", error);
        return [];
    }
};


