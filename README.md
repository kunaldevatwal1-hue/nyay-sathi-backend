# Nyay Sathi

Nyay Sathi is a Node.js, Express 5 and PostgreSQL legal practice management backend with a lightweight React/Vite frontend and local legal-document generation tools.

This repository is **not yet production complete**. The sections below describe the functionality that exists in the current source tree.

## Technology status

| Area | Current source status |
|---|---|
| Backend | Implemented |
| PostgreSQL CRUD | Implemented |
| JWT access tokens | Implemented |
| Refresh-token cookie sessions | Implemented |
| Lawyer profile/password APIs | Implemented |
| Manual hearings and court orders | Implemented |
| Fees/payments | Implemented in backend |
| Case notes/activity | Implemented in backend |
| Legal templates/drafts/PDF/DOCX | Implemented, partially tested |
| Document upload/extraction/search | Implemented, partially tested |
| Ollama assistance | Implemented; optional |
| MCP | Implemented for a limited tool set |
| Docker Compose | Implemented, development configuration |
| Redis | Not implemented |
| BullMQ | Not implemented |
| pgvector/embedding generation | Not implemented |
| LangGraph workflow engine | Not implemented |
| Notifications/reminders | Not implemented |
| Daily court briefing | Not implemented |
| Complete production frontend | Implemented core bilingual PWA screens |

## macOS Apple Silicon setup

### Required dependencies

Install Homebrew and the required local services:

```sh
brew install node@22 postgresql@16 openssl
brew services start postgresql@16
```

Add PostgreSQL and Node 22 to your shell:

```sh
echo 'export PATH="/opt/homebrew/opt/node@22/bin:/opt/homebrew/opt/postgresql@16/bin:$PATH"' >> ~/.zshrc
source ~/.zshrc
node --version
psql --version
```

Use Node.js 22 or newer. PostgreSQL is required for all backend startup.

Puppeteer is already included in the backend dependencies and normally downloads Chromium when `npm install` is run. If Chromium download is unavailable behind a firewall, install a compatible browser and set `PUPPETEER_EXECUTABLE_PATH` when running Puppeteer. The current code passes normal Puppeteer launch options and does not add a repository-specific executable path for local macOS startup.

### PostgreSQL configuration

Do not reset or recreate an existing database. Create a separate development database only if it does not already exist:

```sh
createdb nyay_sathi_dev
psql nyay_sathi_dev -c 'SELECT 1'
```

For a custom PostgreSQL user:

```sh
createuser -d nyay_sathi
createdb -O nyay_sathi nyay_sathi_dev
```

The migrations are forward-only and recorded in `schema_migrations`. They do not reset existing data.

### Backend environment

```sh
cd /Users/kunaldevatwal/Downloads/nyay-sathi-backend/backend
cp .env.example .env
openssl rand -hex 32
```

Put the generated random value into `JWT_SECRET`. Never commit `.env`.

Required variables:

```dotenv
DATABASE_URL=postgresql://YOUR_USER@127.0.0.1:5432/nyay_sathi_dev
JWT_SECRET=replace_with_a_unique_random_secret_of_at_least_32_characters
PORT=3000
```

Optional variables:

```dotenv
ECOURTS_API_KEY=
OLLAMA_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen2.5:1.5b
OCR_LANGS=eng+hin
UPLOAD_DIR=./uploads
```

- `ECOURTS_API_KEY` is optional and is only used by existing eCourts endpoints.
- `OLLAMA_URL` and `OLLAMA_MODEL` are optional.
- `OCR_LANGS` is currently informational because the OCR implementation uses `eng+hin` directly.
- `UPLOAD_DIR` is not currently read by upload code. Upload files are stored under `backend/uploads/templates`, `backend/uploads/cases`, and `backend/uploads/generated`.
- `NODE_ENV=production` enables secure refresh cookies.

Do not use eCourts preview/import endpoints during synthetic testing.

### Install and migrate

```sh
cd /Users/kunaldevatwal/Downloads/nyay-sathi-backend/backend
npm install
npm run migrate
npm start
```

For development with automatic Node restart:

```sh
npm run dev
```

Backend health:

```sh
curl http://127.0.0.1:3000/
curl http://127.0.0.1:3000/api/health
```

The backend starts on `127.0.0.1:3000` and fails startup if `DATABASE_URL` or a sufficiently strong `JWT_SECRET` is absent.

### Frontend

In a separate terminal:

```sh
cd /Users/kunaldevatwal/Downloads/nyay-sathi-backend/frontend
npm install
npm run dev
```

Vite normally serves at `http://localhost:5173` and proxies `/api` to `http://127.0.0.1:3000`.

The frontend is a basic shell for login, cases, templates and document drafts. It does not yet contain separate routed screens for all backend features.

### Optional local OCR

Scanned-image OCR is invoked through the `tesseract` executable.

```sh
brew install tesseract tesseract-lang poppler
tesseract --list-langs
```

Ensure both `eng` and `hin` appear. If Tesseract is absent, image OCR fails with a processing error while the document upload remains registered.

PDF text extraction and DOCX text extraction use `pdf-parse` and `mammoth`. Devanagari output may require additional system fonts for reliable PDF rendering.

### Optional local Ollama

```sh
brew install ollama
ollama serve
ollama pull qwen2.5:1.5b
```

The provider uses `OLLAMA_URL` and `OLLAMA_MODEL`, defaulting to:

- URL: `http://127.0.0.1:11434`
- Model: `qwen2.5:1.5b`

The model is not an embedding model and does not implement RAG embeddings. Ollama is optional; document creation, missing-field checks, preview and rendering continue without it.

Start Ollama if it is not already running as a service:

```sh
ollama serve
```

Then verify:

```sh
curl http://127.0.0.1:11434/api/tags
```

### Optional MCP server

The MCP server is a local stdio process:

```sh
cd /Users/kunaldevatwal/Downloads/nyay-sathi-backend/backend
npm run mcp
```

It requires `DATABASE_URL` and `JWT_SECRET` in `backend/.env` because it connects directly to PostgreSQL.

The currently exposed tools are:

- `get_case_details`
- `get_client_details`
- `get_hearing_history`
- `get_court_orders`
- `list_document_templates`
- `get_template_fields`

It does not currently expose draft creation, document rendering, search, approval or MCP resources.

### Docker

Docker Compose is implemented for development. It starts PostgreSQL, the backend and the frontend:

```sh
cd /Users/kunaldevatwal/Downloads/nyay-sathi-backend
docker compose up --build
```

Services:

- Frontend: `http://127.0.0.1:5173`
- Backend: `http://127.0.0.1:3000`
- PostgreSQL: `127.0.0.1:5432`

Compose is development-only. Replace the development JWT secret and PostgreSQL credentials before any non-local deployment.

Before first Docker startup, migrations must be run manually. PostgreSQL Compose startup alone does not run `npm run migrate`:

```sh
docker compose up -d postgres
docker compose run --rm \
  -e DATABASE_URL=postgresql://nyay:nyay@postgres:5432/nyay_sathi_dev \
  backend npm run migrate
docker compose up -d backend frontend
```

The Compose backend image includes Chromium and Noto fonts. Compose does not start Ollama, Redis or a BullMQ worker. Compose is not currently wired to an embedding model or pgvector.

Stop services:

```sh
docker compose down
```

`docker compose down -v` removes volumes and is destructive. Do not use it on real data.

## Redis and BullMQ

Redis and BullMQ are **not implemented**. There is no `redis`, `ioredis`, `bullmq` dependency, Redis environment variable, queue, queue worker or worker startup command.

Document extraction and rendering currently execute as part of HTTP request handling. They are not background jobs.

## Embeddings and RAG

No embedding model or pgvector extension is configured.

The `document_chunks` table contains a `JSONB embedding` column and a PostgreSQL `TSVECTOR`. Upload processing stores text and creates PostgreSQL full-text indexes, but it does not generate vector embeddings.

Case-document search is PostgreSQL full-text search only. No embedding model is required to start or test the current implementation.

## Tests

Backend unit tests:

```sh
cd /Users/kunaldevatwal/Downloads/nyay-sathi-backend/backend
npm test
```

Current tests cover Handlebars placeholder extraction and HTML escaping. They do not cover the database, authentication, file upload, PDF rendering, DOCX rendering, cross-lawyer isolation or external providers.

Frontend build:

```sh
cd /Users/kunaldevatwal/Downloads/nyay-sathi-backend/frontend
npm run build
```

No frontend test runner is configured.

Postman collections:

```text
NyaySathi.postman_collection.json
NyaySathi.postman_environment.json
postman/NyaySathi-LegalDocuments.postman_collection.json
postman/NyaySathi-Development.postman_environment.json
```

Use synthetic data only. Do not execute eCourts preview or import requests in automated test runs.

## Implemented backend features

- Lawyer registration, login, logout and access-token JWT authentication
- HttpOnly refresh-token cookie, refresh rotation and session revocation
- Profile read/update and password change
- Lawyer-scoped client and case CRUD
- Client village, district, address, notes and archive fields
- Case number, CNR, court, stage, status, category, facts and archive fields
- Hearing create/read/update/delete scoped through its case
- Court-order create/read/update/delete scoped through its case
- Date-specific court diary
- eCourts preview/import integration, when an API key and provider are available
- Client and case searches using existing CRUD helpers
- Legal template create/read/update/delete/approve/extract-fields
- Starter template seeds and template versions
- Case document upload/download/delete
- PDF, DOCX and plain-text extraction
- Synchronous image OCR through Tesseract
- PostgreSQL full-text document search
- Draft create/read/update, missing-field detection and field source tracking
- HTML preview, PDF/DOCX rendering and approval revision history
- Optional Ollama JSON assistance
- Audit log entries for selected document and document-render actions
- Professional fees, fee payments and pending-balance calculation
- Case notes and activity timeline read/write
- Limited local MCP tools

## Implemented but unverified or partial

- PDF/DOCX extraction and output formatting
- Hindi PDF rendering and Devanagari font reliability
- Tesseract OCR availability and Hindi language data
- Cross-lawyer isolation across all document and template routes
- Puppeteer rendering and actual PDF content verification
- Refresh-session browser behavior across different origins
- Profile validation and file-backed signature handling
- Hearing and court-order route parameter validation
- Fee amount and balance transaction behavior
- Full frontend workflow for missing fields, template editor and PDF preview
- MCP runtime behavior and tool coverage

## Missing from the production-readiness master prompt

- Redis and BullMQ queues/workers
- Async document-processing worker
- pgvector and embedding model integration
- Semantic and hybrid retrieval
- LangGraph workflow engine
- Complete MCP draft/render/approval/search tools
- Notifications, reminders and scheduled jobs
- Daily court briefing
- AI chat/counterargument/contradiction workflow
- Complete pagination, filtering and sorting
- Complete client archive/payment timeline UI
- Complete protected hearing/order UI
- Reports, dashboard analytics and billing UI
- Structured logging/metrics and production readiness checks
- CSRF protection, security headers and more complete audit coverage
- Disposable PostgreSQL integration test suite
- Frontend tests
- CI workflow
- Backup/restore automation
- Production secret management and TLS deployment

## Security and operational limitations

- Starter legal templates require lawyer review and are not officially approved court formats.
- Uploaded content is untrusted, and AI responses must not invent facts or legal authority.
- Access tokens are short-lived; refresh tokens are stored as SHA-256 hashes and delivered in HttpOnly cookies.
- The frontend no longer stores the access token or refresh token in localStorage.
- `DELETE` routes should only be used against disposable development records unless intentional data-retention and backup policies are established.
- eCourts API calls can consume provider credits and should remain disabled during testing.
- File storage is local filesystem storage in development and needs backups/object storage for deployment.
- This repository has not been fully security-tested or approved for real confidential legal data.

## Primary API areas

- Auth: `/api/auth/register`, `/api/auth/login`, `/api/auth/refresh`, `/api/auth/logout`, `/api/auth/me`, `/api/auth/change-password`
- Clients: `/api/clients`
- Cases: `/api/cases`
- Hearings: `/api/hearings/:caseId`
- Court orders: `/api/orders/:caseId`
- Diary: `/api/diary`
- Templates: `/api/templates`
- Documents/drafts: `/api/cases/:id/documents`, `/api/drafts`, `/api/documents/:id`
- Fees: `/api/fees`
- Case notes/activity: `/api/cases/:id/notes`, `/api/cases/:id/activity`
