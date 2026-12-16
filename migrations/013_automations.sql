-- Care automation flows (trigger + steps). Running a flow enrols customers once and creates
-- sale tasks; emails are only scheduled as actions here, never sent.
CREATE TABLE IF NOT EXISTS automations (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  flow JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','paused')),
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_run_at TIMESTAMPTZ,
  is_demo BOOLEAN NOT NULL
);
CREATE TABLE IF NOT EXISTS automation_enrollments (
  id BIGSERIAL PRIMARY KEY,
  automation_id BIGINT NOT NULL REFERENCES automations(id) ON DELETE CASCADE,
  customer_id BIGINT NOT NULL REFERENCES customers(customer_id) ON DELETE CASCADE,
  lead_id BIGINT REFERENCES leads(id) ON DELETE SET NULL,
  entered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  is_demo BOOLEAN NOT NULL,
  UNIQUE (automation_id, customer_id)
);
CREATE TABLE IF NOT EXISTS automation_actions (
  id BIGSERIAL PRIMARY KEY,
  automation_id BIGINT NOT NULL REFERENCES automations(id) ON DELETE CASCADE,
  enrollment_id BIGINT NOT NULL REFERENCES automation_enrollments(id) ON DELETE CASCADE,
  step_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('email','task','assign')),
  due_at TIMESTAMPTZ NOT NULL,
  text TEXT NOT NULL,
  task_id BIGINT REFERENCES care_tasks(id) ON DELETE SET NULL,
  is_demo BOOLEAN NOT NULL
);
CREATE INDEX IF NOT EXISTS automation_actions_auto_idx ON automation_actions (automation_id, kind);
