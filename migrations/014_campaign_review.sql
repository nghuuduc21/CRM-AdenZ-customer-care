-- Campaign approval flow (draft -> pending -> approved -> sent) and what was known at send time.
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS submitted_by TEXT;
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ;
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS review_note TEXT;
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS sent_by TEXT;
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS recipients INTEGER;
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS excluded JSONB;
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS messages_campaign_idx ON messages (campaign_id) WHERE campaign_id IS NOT NULL;
