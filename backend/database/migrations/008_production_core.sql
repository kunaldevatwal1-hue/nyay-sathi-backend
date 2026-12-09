ALTER TABLE lawyers
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS office_address TEXT,
  ADD COLUMN IF NOT EXISTS practice_location TEXT,
  ADD COLUMN IF NOT EXISTS preferred_language TEXT DEFAULT 'en',
  ADD COLUMN IF NOT EXISTS default_court TEXT,
  ADD COLUMN IF NOT EXISTS letterhead JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS signature_path TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS refresh_sessions (
  id SERIAL PRIMARY KEY,
  lawyer_id INT NOT NULL REFERENCES lawyers(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  user_agent TEXT,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS refresh_sessions_lawyer_idx ON refresh_sessions(lawyer_id);

ALTER TABLE clients
  ADD COLUMN IF NOT EXISTS district TEXT,
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

ALTER TABLE cases
  ADD COLUMN IF NOT EXISTS judge_name TEXT,
  ADD COLUMN IF NOT EXISTS case_category TEXT,
  ADD COLUMN IF NOT EXISTS facts TEXT,
  ADD COLUMN IF NOT EXISTS legal_provisions TEXT,
  ADD COLUMN IF NOT EXISTS case_notes TEXT,
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE hearings
  ADD COLUMN IF NOT EXISTS hearing_type TEXT,
  ADD COLUMN IF NOT EXISTS outcome TEXT,
  ADD COLUMN IF NOT EXISTS next_action TEXT,
  ADD COLUMN IF NOT EXISTS appearance_status TEXT,
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS reminder_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE court_orders
  ADD COLUMN IF NOT EXISTS title TEXT,
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS professional_fees (
  id SERIAL PRIMARY KEY,
  lawyer_id INT NOT NULL REFERENCES lawyers(id) ON DELETE CASCADE,
  case_id INT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  client_id INT REFERENCES clients(id),
  description TEXT,
  amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  due_date DATE,
  status TEXT NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS fee_payments (
  id SERIAL PRIMARY KEY,
  lawyer_id INT NOT NULL REFERENCES lawyers(id) ON DELETE CASCADE,
  fee_id INT NOT NULL REFERENCES professional_fees(id) ON DELETE CASCADE,
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  payment_date DATE NOT NULL DEFAULT CURRENT_DATE,
  payment_method TEXT,
  reference TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS case_notes (
  id SERIAL PRIMARY KEY,
  lawyer_id INT NOT NULL REFERENCES lawyers(id) ON DELETE CASCADE,
  case_id INT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  title TEXT,
  content TEXT NOT NULL,
  pinned BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS case_activity (
  id SERIAL PRIMARY KEY,
  lawyer_id INT NOT NULL REFERENCES lawyers(id) ON DELETE CASCADE,
  case_id INT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS clients_lawyer_archive_idx ON clients(lawyer_id, archived_at);
CREATE INDEX IF NOT EXISTS cases_lawyer_archive_idx ON cases(lawyer_id, archived_at);
CREATE INDEX IF NOT EXISTS cases_next_hearing_idx ON cases(lawyer_id, next_hearing_date);
CREATE INDEX IF NOT EXISTS professional_fees_lawyer_case_idx ON professional_fees(lawyer_id, case_id);
