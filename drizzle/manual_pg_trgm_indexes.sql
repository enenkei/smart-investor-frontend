-- Optional PostgreSQL trigram indexes for fast leading-wildcard ILIKE searches
-- Run once against your PostgreSQL database after `npm run db:push`:

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS idx_etf_meta_symbol_trgm
  ON etf_metadata USING gin (symbol gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_etf_meta_name_trgm
  ON etf_metadata USING gin (etf_name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_fund_scores_ticker_trgm
  ON fundamental_scores USING gin (ticker gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_fund_scores_name_trgm
  ON fundamental_scores USING gin (name gin_trgm_ops);
