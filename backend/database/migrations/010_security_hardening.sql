ALTER TABLE lawyers
  ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS failed_login_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ;

ALTER TABLE refresh_sessions
  ADD COLUMN IF NOT EXISTS family_id UUID,
  ADD COLUMN IF NOT EXISTS replaced_by_hash TEXT;

ALTER TABLE cases ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS cases_deleted_at_idx ON cases(deleted_at);
CREATE INDEX IF NOT EXISTS cases_lawyer_next_hearing_idx ON cases(lawyer_id, next_hearing_date);
CREATE INDEX IF NOT EXISTS hearings_case_idx ON hearings(case_id);
CREATE INDEX IF NOT EXISTS court_orders_case_idx ON court_orders(case_id);
CREATE INDEX IF NOT EXISTS clients_lawyer_name_idx ON clients(lawyer_id, name);
CREATE INDEX IF NOT EXISTS clients_lawyer_village_idx ON clients(lawyer_id, village);

ALTER TABLE audit_logs
  ADD COLUMN IF NOT EXISTS ip_address TEXT,
  ADD COLUMN IF NOT EXISTS ts TIMESTAMPTZ NOT NULL DEFAULT now();
