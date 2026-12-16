-- Anonymised CSV imports: each upload is one batch that can be removed as a whole.
CREATE TABLE IF NOT EXISTS import_batches (
  id BIGSERIAL PRIMARY KEY,
  file_name TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  rows_total INTEGER NOT NULL,
  rows_imported INTEGER NOT NULL,
  rows_rejected INTEGER NOT NULL,
  is_demo BOOLEAN NOT NULL
);
ALTER TABLE leads ADD COLUMN IF NOT EXISTS import_batch_id BIGINT REFERENCES import_batches(id);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS import_batch_id BIGINT REFERENCES import_batches(id);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS import_batch_id BIGINT REFERENCES import_batches(id);
CREATE INDEX IF NOT EXISTS leads_import_batch_idx ON leads (import_batch_id) WHERE import_batch_id IS NOT NULL;
