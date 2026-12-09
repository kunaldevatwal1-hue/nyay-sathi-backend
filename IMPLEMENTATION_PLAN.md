# Nyay Sathi Implementation Plan

## Source of truth

The implementation status is derived from the repository source, migrations and running behavior. This plan preserves existing APIs and uses forward-only migrations.

## Phase 1 - Repository audit and baseline

- [ ] Document implemented, partial and missing areas in `DEVELOPMENT_STATUS.md`
- [ ] Verify migrations, authentication, CRUD ownership and document generation
- [ ] Protect all private routes with lawyer-scoped authorization

## Phase 2 - Authentication and profiles

- [ ] Extend lawyers for profile settings
- [ ] Add refresh-session storage and secure logout
- [ ] Add current-profile, profile-update and password-change endpoints
- [ ] Move browser authentication from long-lived localStorage where feasible

## Phase 3 - Core legal records

- [ ] Add client archive, notes and district fields
- [ ] Add case archive and richer case metadata
- [ ] Complete hearing CRUD
- [ ] Complete court-order CRUD
- [ ] Add pagination, filters and sorting to list endpoints

## Phase 4 - Practice operations

- [ ] Add fees, payments and pending balances
- [ ] Add case notes and activity timeline
- [ ] Add hearing reminders and notifications
- [ ] Add dashboard and court briefing data

## Phase 5 - Document and AI workflow

- [ ] Keep manual document generation independent of AI
- [ ] Complete OCR status and extraction errors
- [ ] Complete PDF/DOCX verification
- [ ] Complete RAG embedding and hybrid search
- [ ] Complete LangGraph persistent workflow
- [ ] Expand MCP authorization tools

## Phase 6 - Frontend

- [ ] Replace basic shell with routed screens
- [ ] Add authenticated session handling
- [ ] Add clients, cases, hearings, diary and payments
- [ ] Add document wizard and PDF preview
- [ ] Add Hindi/English language support

## Phase 7 - Production hardening

- [ ] Add rate limiting, security headers and CSRF protection
- [ ] Add structured logging and redaction
- [ ] Add health/readiness checks
- [ ] Add Docker and Docker Compose
- [ ] Add backups and migration verification
- [ ] Expand backend and frontend tests

## Phase 8 - Delivery

- [ ] Update Postman collections and environment
- [ ] Update setup and deployment documentation
- [ ] Run migrations and automated tests
- [ ] Produce final verification report
