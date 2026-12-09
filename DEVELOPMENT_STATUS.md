# Nyay Sathi Development Status

This status reflects actual repository source and migrations.

## Implemented

- Express 5 backend with PostgreSQL parameterized raw SQL
- Lawyer registration and login
- JWT bearer authentication
- Lawyer-scoped client, case, hearing, order and diary queries
- Legal template management
- Starter templates and template versions
- Case document upload and text extraction
- Full-text case-document search
- Handlebars-safe template rendering
- PDF and DOCX generation
- Draft fields, missing-field detection and revisions
- Draft approval and generated-document history
- Audit log table
- Optional Ollama provider with JSON validation
- Local MCP server with selected authorized tools
- React/Vite/Tailwind shell
- Postman collections and testing guide
- Refresh-session rotation, revoke and logout
- Lawyer profile, profile update and password change endpoints
- Lawyer profile fields for phone, office, practice location and letterhead settings
- Client district, notes and archive fields
- Case category, judge, facts, provisions, notes and archive fields
- Hearing and court-order create, update and delete routes
- Professional fee, payment and pending-balance tables
- Case notes and activity timeline endpoints

## Implemented but unverified

- Uploaded PDF/DOCX extraction
- Tesseract image OCR
- Puppeteer PDF rendering
- DOCX output formatting
- Cross-lawyer isolation under every document route
- MCP tool behavior

## Partial

- Authentication: refresh sessions and profile endpoints exist, but full session-management hardening is incomplete
- Cases and clients: basic CRUD and archive fields exist, but pagination and archive filtering are incomplete
- Frontend: no routed architecture or complete workflow screens
- Document search: PostgreSQL full-text search only
- OCR: synchronous and image-only behavior
- Agent workflow: persisted runs exist but no controlled workflow engine
- RAG: chunk storage exists; pgvector and hybrid retrieval are incomplete
- Deployment: Docker Compose exists, but migrations and production secrets are manual
- Testing: limited unit tests and no disposable database integration suite

## Missing

- Notification and reminder jobs
- Redis/BullMQ background processing
- Daily court briefing
- AI assistant chat workflow
- Complete pgvector semantic retrieval
- Production logging and metrics
- Docker Compose and deployment configuration
- Automated CI

## External dependencies

- PostgreSQL is required
- eCourts API credentials are optional and must not be used in synthetic tests
- Ollama is optional
- Tesseract is optional for scanned image OCR
- Puppeteer Chromium is required for PDF generation
- Redis is not currently used
