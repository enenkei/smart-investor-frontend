-- Seed notable SEC 13F Super Investors into investor_directory
-- Idempotent: skips any CIK already present.

INSERT INTO investor_directory (cik, display_name, legal_name, investor_type, is_active, last_sync_date, updated_at)
VALUES
  ('0001067983', 'Warren Buffett (Berkshire Hathaway)', 'BERKSHIRE HATHAWAY INC', 'Value / Conglomerate', true, NOW(), NOW()),
  ('0001336528', 'Bill Ackman (Pershing Square)', 'Pershing Square Capital Management, L.P.', 'Activist / Concentrated', true, NOW(), NOW()),
  ('0001649339', 'Michael Burry (Scion Asset Mgmt)', 'Scion Asset Management, LLC', 'Contrarian / Deep Value', true, NOW(), NOW()),
  ('0001350694', 'Ray Dalio (Bridgewater Associates)', 'Bridgewater Associates, LP', 'Global Macro', true, NOW(), NOW()),
  ('0001166559', 'Bill & Melinda Gates Foundation', 'BILL & MELINDA GATES FOUNDATION TRUST', 'Endowment / Long-Term', true, NOW(), NOW()),
  ('0001536411', 'Stanley Druckenmiller (Duquesne)', 'Duquesne Family Office LLC', 'Macro / Growth', true, NOW(), NOW()),
  ('0001061768', 'Seth Klarman (Baupost Group)', 'BAUPOST GROUP LLC/MA', 'Deep Value', true, NOW(), NOW()),
  ('0001656456', 'David Tepper (Appaloosa)', 'Appaloosa LP', 'Event-Driven / Value', true, NOW(), NOW()),
  ('0001541617', 'Howard Marks (Oaktree Capital)', 'Oaktree Capital Management LP', 'Distressed / Value', true, NOW(), NOW()),
  ('0001037389', 'Renaissance Technologies', 'RENAISSANCE TECHNOLOGIES LLC', 'Quantitative', true, NOW(), NOW()),
  ('0001697748', 'Cathie Wood (ARK Invest)', 'ARK Investment Management LLC', 'Disruptive Growth', true, NOW(), NOW()),
  ('0001423053', 'Ken Griffin (Citadel Advisors)', 'CITADEL ADVISORS LLC', 'Multi-Strategy', true, NOW(), NOW()),
  ('0001103804', 'Terry Smith (Fundsmith)', 'Fundsmith LLP', 'Quality Compounders', true, NOW(), NOW()),
  ('0001766504', 'Li Lu (Himalaya Capital)', 'Himalaya Capital Management LLC', 'Long-Term Value', true, NOW(), NOW()),
  ('0001510387', 'Chase Coleman (Tiger Global)', 'TIGER GLOBAL MANAGEMENT LLC', 'Tech / Growth', true, NOW(), NOW())
ON CONFLICT (cik) DO NOTHING;
