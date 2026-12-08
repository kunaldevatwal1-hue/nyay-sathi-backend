# Nyay Sathi — backend MVP
Node.js 22+, PostgreSQL, Express 5, raw SQL. Use a NEW development database, not your existing database: the schema now requires lawyer ownership. Existing data is not migrated.

```sh
cd backend
npm install
createdb nyay_sathi_dev
cp .env.example .env
openssl rand -hex 32
# edit .env with your database username, generated JWT secret and API key
npm run migrate
npm run dev
```
Postman: POST /api/auth/register with JSON {"name":"Demo Lawyer","email":"demo@example.com","password":"demo-password-123"}; POST /api/auth/login with email/password. Copy token into Authorization Bearer Token for all other routes. Base URL http://localhost:3000.

## Frontend

Start the backend as above, then in another terminal:

```sh
cd frontend
npm install
npm run dev
```

Open the Vite URL shown in the terminal (normally http://localhost:5173). The development server proxies `/api` requests to the backend at http://localhost:3000. For a production deployment, configure the web server or reverse proxy to serve the frontend and route `/api` requests to the backend.

- GET/POST /api/clients; GET/PATCH/DELETE /api/clients/:id; GET /api/clients?search=Ram. POST body {"name":"Demo Client","village":"Rampur"}.
- GET/POST /api/cases; GET/PATCH/DELETE /api/cases/:id. Manual POST body {"case_number":"BA/1/2026","court_name":"Demo Court","client_id":1} (use your actual client ID).
- GET /api/cases/external/:cnr previews external case; POST /api/cases/import/:cnr with {"confirm":true} imports or refreshes. Both may consume credits. Verify case belongs to your practice before importing. Link client via PATCH. Import replaces external hearing/order metadata atomically, not manual rows.
- GET /api/hearings/:caseId and /api/orders/:caseId list imported records.
- GET /api/diary?date=2026-12-08 lists upcoming cases for a date, not a complete historical diary.

Limitations: syntax checked only; no live database or authenticated API test. Registration is not verified lawyer identity. No frontend, AI, bulk search, automatic sync, PDF download, manual hearing/order write APIs, pagination, audit trail, or production hardening. Delete case cascades to hearing/order records; use dummy data only. External provider terms, coverage and storage permissions need verification. Never commit .env. Do not deploy with real records until security, validation, backups and retention policies are reviewed. Existing database requires a separate migration plan.
