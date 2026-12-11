-- Lead scoring: business attributes captured when a travel lead is received,
-- trained model versions, and the latest score of every open lead.

ALTER TABLE leads
  ADD COLUMN IF NOT EXISTS destination TEXT,
  ADD COLUMN IF NOT EXISTS pax_count INTEGER CHECK (pax_count IS NULL OR pax_count > 0),
  ADD COLUMN IF NOT EXISTS budget_per_pax NUMERIC(14,2) CHECK (budget_per_pax IS NULL OR budget_per_pax >= 0),
  ADD COLUMN IF NOT EXISTS travel_month DATE,
  ADD COLUMN IF NOT EXISTS first_response_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS lost_reason TEXT;

ALTER TABLE activities ADD COLUMN IF NOT EXISTS lead_id BIGINT REFERENCES leads(id) ON DELETE SET NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS lead_id BIGINT REFERENCES leads(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS leads_created_idx ON leads (is_demo, created_at);
CREATE INDEX IF NOT EXISTS activities_lead_idx ON activities (lead_id, created_at);
CREATE INDEX IF NOT EXISTS activities_customer_time_idx ON activities (customer_id, created_at);
CREATE INDEX IF NOT EXISTS orders_customer_time_idx ON orders (customer_id, order_at);
CREATE INDEX IF NOT EXISTS messages_customer_time_idx ON messages (customer_id, sent_at);

CREATE TABLE IF NOT EXISTS lead_model_runs (
  id BIGSERIAL PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by TEXT NOT NULL,
  algorithm TEXT NOT NULL,
  snapshot_days INTEGER NOT NULL,
  outcome_days INTEGER NOT NULL,
  model JSONB NOT NULL,
  metrics JSONB NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT false,
  is_demo BOOLEAN NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS lead_model_runs_one_active ON lead_model_runs (is_demo) WHERE is_active;

CREATE TABLE IF NOT EXISTS lead_scores (
  lead_id BIGINT PRIMARY KEY REFERENCES leads(id) ON DELETE CASCADE,
  model_run_id BIGINT NOT NULL REFERENCES lead_model_runs(id) ON DELETE CASCADE,
  scored_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  probability NUMERIC(6,5) NOT NULL,
  score INTEGER NOT NULL CHECK (score BETWEEN 0 AND 100),
  tier TEXT NOT NULL CHECK (tier IN ('hot','warm','cold')),
  expected_revenue NUMERIC(16,2),
  rule_score INTEGER,
  factors JSONB NOT NULL DEFAULT '[]'::jsonb,
  next_action TEXT,
  is_demo BOOLEAN NOT NULL
);
CREATE INDEX IF NOT EXISTS lead_scores_rank_idx ON lead_scores (is_demo, score DESC);

CREATE TABLE IF NOT EXISTS api_keys (
  id BIGSERIAL PRIMARY KEY,
  label TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  key_prefix TEXT NOT NULL,
  scopes JSONB NOT NULL DEFAULT '["leads:read","leads:score"]'::jsonb,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ
);
