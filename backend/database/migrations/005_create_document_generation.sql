CREATE TABLE document_templates (
  id SERIAL PRIMARY KEY,
  lawyer_id INT REFERENCES lawyers(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  category TEXT,
  applicable_case_types TEXT[] DEFAULT '{}',
  applicable_hearing_stages TEXT[] DEFAULT '{}',
  court_name TEXT,
  jurisdiction TEXT,
  language TEXT NOT NULL DEFAULT 'en',
  content TEXT NOT NULL DEFAULT '',
  original_file_path TEXT,
  original_file_name TEXT,
  page_size TEXT NOT NULL DEFAULT 'A4',
  orientation TEXT NOT NULL DEFAULT 'portrait',
  margins JSONB NOT NULL DEFAULT '{"top":20,"right":20,"bottom":20,"left":20}'::jsonb,
  font_family TEXT NOT NULL DEFAULT 'Noto Sans Devanagari',
  font_size INT NOT NULL DEFAULT 12,
  line_spacing NUMERIC NOT NULL DEFAULT 1.5,
  first_page_layout JSONB NOT NULL DEFAULT '{"mode":"full"}'::jsonb,
  header_footer JSONB NOT NULL DEFAULT '{}'::jsonb,
  signature_sections JSONB NOT NULL DEFAULT '[]'::jsonb,
  version INT NOT NULL DEFAULT 1,
  approval_status TEXT NOT NULL DEFAULT 'REVIEW_REQUIRED',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT document_templates_status_check CHECK (approval_status IN ('DRAFT','APPROVED','REVIEW_REQUIRED'))
);

CREATE TABLE template_versions (
  id SERIAL PRIMARY KEY,
  template_id INT NOT NULL REFERENCES document_templates(id) ON DELETE CASCADE,
  lawyer_id INT REFERENCES lawyers(id) ON DELETE CASCADE,
  version INT NOT NULL,
  content TEXT NOT NULL,
  layout JSONB NOT NULL DEFAULT '{}'::jsonb,
  fields_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(template_id, version)
);

CREATE TABLE template_fields (
  id SERIAL PRIMARY KEY,
  template_id INT NOT NULL REFERENCES document_templates(id) ON DELETE CASCADE,
  lawyer_id INT REFERENCES lawyers(id) ON DELETE CASCADE,
  field_key TEXT NOT NULL,
  label TEXT NOT NULL,
  field_type TEXT NOT NULL DEFAULT 'text',
  required BOOLEAN NOT NULL DEFAULT false,
  options JSONB NOT NULL DEFAULT '[]'::jsonb,
  default_value TEXT,
  help_text TEXT,
  source_hint TEXT,
  UNIQUE(template_id, field_key)
);

CREATE TABLE case_documents (
  id SERIAL PRIMARY KEY,
  lawyer_id INT NOT NULL REFERENCES lawyers(id) ON DELETE CASCADE,
  case_id INT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  document_type TEXT,
  original_name TEXT NOT NULL,
  stored_name TEXT NOT NULL,
  file_path TEXT NOT NULL,
  mime_type TEXT,
  file_size BIGINT,
  processing_status TEXT NOT NULL DEFAULT 'PENDING',
  extraction_error TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE document_extractions (
  id SERIAL PRIMARY KEY,
  document_id INT NOT NULL REFERENCES case_documents(id) ON DELETE CASCADE,
  lawyer_id INT NOT NULL REFERENCES lawyers(id) ON DELETE CASCADE,
  extracted_text TEXT,
  page_count INT,
  processing_status TEXT NOT NULL DEFAULT 'PENDING',
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE document_chunks (
  id SERIAL PRIMARY KEY,
  document_id INT NOT NULL REFERENCES case_documents(id) ON DELETE CASCADE,
  lawyer_id INT NOT NULL REFERENCES lawyers(id) ON DELETE CASCADE,
  case_id INT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  chunk_index INT NOT NULL,
  page_number INT,
  content TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  embedding JSONB,
  search_vector TSVECTOR,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE generated_documents (
  id SERIAL PRIMARY KEY,
  lawyer_id INT NOT NULL REFERENCES lawyers(id) ON DELETE CASCADE,
  case_id INT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  hearing_id INT REFERENCES hearings(id) ON DELETE SET NULL,
  template_id INT NOT NULL REFERENCES document_templates(id),
  template_version_id INT REFERENCES template_versions(id),
  title TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'DRAFT',
  field_values JSONB NOT NULL DEFAULT '{}'::jsonb,
  input_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  rendered_html TEXT,
  pdf_path TEXT,
  docx_path TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_at TIMESTAMPTZ,
  CONSTRAINT generated_documents_state_check CHECK (state IN ('DRAFT','MISSING_INFORMATION','GENERATING','REVIEW_REQUIRED','APPROVED','FAILED'))
);

CREATE TABLE document_revisions (
  id SERIAL PRIMARY KEY,
  document_id INT NOT NULL REFERENCES generated_documents(id) ON DELETE CASCADE,
  lawyer_id INT NOT NULL REFERENCES lawyers(id) ON DELETE CASCADE,
  revision INT NOT NULL,
  field_values JSONB NOT NULL,
  rendered_html TEXT,
  pdf_path TEXT,
  docx_path TEXT,
  state TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(document_id, revision)
);

CREATE TABLE document_field_values (
  id SERIAL PRIMARY KEY,
  document_id INT NOT NULL REFERENCES generated_documents(id) ON DELETE CASCADE,
  lawyer_id INT NOT NULL REFERENCES lawyers(id) ON DELETE CASCADE,
  field_key TEXT NOT NULL,
  field_value TEXT,
  source TEXT NOT NULL,
  verified BOOLEAN NOT NULL DEFAULT false,
  conflict BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(document_id, field_key)
);

CREATE TABLE document_citations (
  id SERIAL PRIMARY KEY,
  document_id INT NOT NULL REFERENCES generated_documents(id) ON DELETE CASCADE,
  lawyer_id INT NOT NULL REFERENCES lawyers(id) ON DELETE CASCADE,
  citation_type TEXT,
  title TEXT,
  reference TEXT,
  page_number INT,
  document_id_source INT REFERENCES case_documents(id),
  verified BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE document_approvals (
  id SERIAL PRIMARY KEY,
  document_id INT NOT NULL REFERENCES generated_documents(id) ON DELETE CASCADE,
  lawyer_id INT NOT NULL REFERENCES lawyers(id) ON DELETE CASCADE,
  approved BOOLEAN NOT NULL,
  revision INT NOT NULL,
  snapshot JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE agent_runs (
  id SERIAL PRIMARY KEY,
  lawyer_id INT NOT NULL REFERENCES lawyers(id) ON DELETE CASCADE,
  document_id INT REFERENCES generated_documents(id) ON DELETE CASCADE,
  workflow TEXT NOT NULL,
  step TEXT NOT NULL,
  status TEXT NOT NULL,
  state JSONB NOT NULL DEFAULT '{}'::jsonb,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE audit_logs (
  id SERIAL PRIMARY KEY,
  lawyer_id INT REFERENCES lawyers(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id INT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX document_templates_lawyer_idx ON document_templates(lawyer_id);
CREATE INDEX template_fields_template_idx ON template_fields(template_id);
CREATE INDEX case_documents_case_idx ON case_documents(case_id);
CREATE INDEX document_chunks_case_idx ON document_chunks(case_id);
CREATE INDEX document_chunks_search_idx ON document_chunks USING GIN(search_vector);
CREATE INDEX generated_documents_lawyer_case_idx ON generated_documents(lawyer_id, case_id);
