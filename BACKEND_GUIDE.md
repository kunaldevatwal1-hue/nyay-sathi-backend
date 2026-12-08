# Nyay Sathi backend guide

This guide describes the backend as it is implemented in this repository. It distinguishes existing behavior from suggestions; it does not imply that optional or recommended features already exist.

## 1. Architecture at a glance

Nyay Sathi is an ES-module Node.js application using Express 5 and PostgreSQL. Authentication uses JWTs; passwords are stored as bcrypt hashes. The eCourts integration calls an external provider using a configured API key.

```mermaid
flowchart LR
    Client["Postman / frontend"] -->|HTTP + JSON| App["Express app<br/>src/app.js"]
    App --> Public["Public auth router<br/>/api/auth"]
    App --> Auth["Bearer-token middleware<br/>src/middlewares/auth.js"]
    Auth --> Routes["Protected routers<br/>clients, cases, diary,<br/>hearings, orders"]
    Routes --> Controllers["Controllers"]
    Controllers --> Repositories["Repositories / CRUD helper"]
    Repositories --> Pool["PostgreSQL connection pool"]
    Pool --> DB[("PostgreSQL")]
    Routes --> Ecourts["eCourts service"]
    Ecourts --> Provider["eCourts partner API"]
    App --> Errors["Express error handler"]
```

### Folder structure and file responsibilities

```text
backend/
├── package.json
├── database/
│   ├── migrate.js
│   └── migrations/
│       ├── 000_create_lawyers.sql
│       ├── 001_create_clients.sql
│       ├── 002_create_cases.sql
│       ├── 003_create_hearings.sql
│       └── 004_create_court_orders.sql
└── src/
    ├── app.js
    ├── server.js
    ├── config/db.js
    ├── integrations/ecourts/ecourts.service.js
    ├── middlewares/auth.js
    ├── modules/
    │   ├── auth/auth.routes.js
    │   ├── cases/{case.routes.js, case.controller.js, case.repository.js}
    │   ├── clients/{client.routes.js, client.controller.js, client.repository.js}
    │   ├── diary/diary.routes.js
    │   ├── hearings/{hearing.routes.js, hearing.controller.js, hearing.repository.js}
    │   └── orders/{order.routes.js, order.controller.js, order.repository.js}
    └── utils/crud.js
```

| File | Responsibility |
|---|---|
| `src/server.js` | Loads environment variables, checks required settings, checks PostgreSQL, then listens on `127.0.0.1`. |
| `src/app.js` | Creates the Express app, installs JSON parsing, mounts public and protected routers, and maps errors to HTTP responses. |
| `src/config/db.js` | Creates the shared `pg.Pool` using `DATABASE_URL`. |
| `src/middlewares/auth.js` | Verifies an HS256 Bearer JWT and places its numeric subject on `req.lawyerId`. |
| `src/utils/crud.js` | Builds owner-scoped repository operations and reusable CRUD handlers for clients and cases. |
| `src/modules/auth/auth.routes.js` | Registers and logs in lawyers; hashes passwords and signs JWTs. |
| `src/modules/clients/client.routes.js` | Declares client CRUD routes and validates numeric `:id` route parameters. |
| `src/modules/clients/client.controller.js` | Configures shared CRUD handlers; `name` is required when creating a client. |
| `src/modules/clients/client.repository.js` | Defines the allowed client fields and creates the client repository. |
| `src/modules/cases/case.routes.js` | Declares manual case CRUD and the eCourts preview/import routes. |
| `src/modules/cases/case.controller.js` | Configures shared CRUD handlers; `case_number` is required when creating a case. |
| `src/modules/cases/case.repository.js` | Defines allowed case fields and imports/refreshes a case and its eCourts records in a transaction. |
| `src/modules/diary/diary.routes.js` | Returns non-disposed cases for one requested next-hearing date. |
| `src/modules/hearings/hearing.routes.js` | Declares the read-only hearing-history endpoint. |
| `src/modules/hearings/hearing.controller.js` | Calls the hearing repository and sends the rows as JSON. |
| `src/modules/hearings/hearing.repository.js` | Reads hearings through their parent case and scopes them to the owning lawyer. |
| `src/modules/orders/order.routes.js` | Declares the read-only court-order endpoint. |
| `src/modules/orders/order.controller.js` | Calls the order repository and sends the rows as JSON. |
| `src/modules/orders/order.repository.js` | Reads orders through their parent case and scopes them to the owning lawyer. |
| `src/integrations/ecourts/ecourts.service.js` | Validates CNRs, calls the provider, and checks its response. |
| `database/migrate.js` | Runs sorted SQL migrations once each, recording their names in `schema_migrations`. |
| `database/migrations/*.sql` | Define the PostgreSQL tables, constraints, and relationships. |
| `package.json` | Defines runtime dependencies and `dev`, `start`, and `migrate` scripts. There is no test script. |

## 2. Database model

`lawyer_id` is the tenant boundary: every lawyer's clients and cases belong to that lawyer. A case may reference a client only when both IDs belong to the same lawyer (the composite foreign key in the cases migration enforces this). Hearings and orders belong to cases and cascade-delete when a case is deleted.

```mermaid
erDiagram
    LAWYERS {
        int id PK
        text name
        text email UK
        text password_hash
        text bar_number
    }
    CLIENTS {
        int id PK
        int lawyer_id FK
        text name
        text phone
        text village
        text address
        timestamptz created_at
    }
    CASES {
        int id PK
        int lawyer_id FK
        int client_id FK
        varchar cnr_number
        text case_number
        text case_type
        text court_name
        text party_name
        text_array petitioners
        text_array respondents
        text case_status
        text case_stage
        date filing_date
        date registration_date
        date last_hearing_date
        date next_hearing_date
        date decision_date
        text acts_and_sections
        jsonb raw_data
        timestamptz last_synced_at
    }
    HEARINGS {
        int id PK
        int case_id FK
        date business_date
        date hearing_date
        text judge_name
        text purpose
        text source
    }
    COURT_ORDERS {
        int id PK
        int case_id FK
        date order_date
        text order_type
        text order_url
        text source
    }
    LAWYERS ||--o{ CLIENTS : owns
    LAWYERS ||--o{ CASES : owns
    CLIENTS o|--o{ CASES : represents
    CASES ||--o{ HEARINGS : has
    CASES ||--o{ COURT_ORDERS : has
```

The diagram summarizes the migrations in `backend/database/migrations/`. Actual constraints are authoritative; for example, `cnr_number` is unique per lawyer, and `client_id` is nullable.

## 3. Startup and database connection

### Start locally

Follow the setup in `README.md`. In brief:

1. Use a new development database, not an existing data-bearing database.
2. Configure `backend/.env` from `.env.example`.
3. Install backend dependencies with `cd backend && npm install`.
4. Run `npm run migrate`, then `npm run dev`.
5. Start the frontend separately if needed.

Environment variable names used by this backend are `DATABASE_URL`, `JWT_SECRET`, optional `ECOURTS_API_KEY`, and optional `PORT`. The server requires a database URL and a JWT secret of at least 32 characters that does not start with `replace_`. The server defaults to port `3000` and binds to loopback (`127.0.0.1`); a reverse proxy is needed to expose it outside the local machine. Never copy real secret values into docs, Postman exports, or source control.

### Startup sequence

1. `src/server.js` imports `dotenv/config`, which loads `.env`.
2. `src/config/db.js` creates a PostgreSQL connection pool from `DATABASE_URL`.
3. `server.js` checks `DATABASE_URL` and `JWT_SECRET`.
4. `await pool.query('SELECT 1')` proves the database is reachable before listening.
5. The Express app begins listening on the configured port (or `3000`).

The pool is shared by all route modules. A query uses `pool.query(...)` for a single operation. The eCourts import instead calls `pool.connect()` to pin one connection for `BEGIN`, all writes, and `COMMIT`/`ROLLBACK`.

### Migration runner

`database/migrate.js` takes a connection, starts a transaction, and acquires `pg_advisory_xact_lock(81234)` so concurrent migrators serialize. It creates `schema_migrations`, reads `.sql` filenames in sorted order, skips names already recorded, executes each remaining file, records it, and commits. On failure it rolls back, prints the error message, sets a failing exit code, and releases/ends the connection pool.

## 4. How a request travels through Express

For `GET /api/clients`:

1. `src/app.js` parses JSON bodies (up to 100 KB) and matches `/api/clients`.
2. The `/api/clients` router is mounted behind `auth`.
3. `src/middlewares/auth.js` verifies `Authorization: Bearer <JWT>`, then sets `req.lawyerId`.
4. `src/modules/clients/client.routes.js` dispatches `GET /` to the controller configured in `client.controller.js`.
5. `controllers()` in `src/utils/crud.js` calls `repo.list(req.lawyerId, req.query.search)`.
6. `repository()` in `src/utils/crud.js` runs a parameterized query filtered by `lawyer_id`.
7. The controller serializes the returned rows with `res.json(...)`.

Registration and login are mounted before the protected routers, so they do not require a JWT. In Express 5, rejected promises from async route handlers are passed to the error middleware. The final handler in `src/app.js` maps common PostgreSQL input errors to 400, common constraint errors to 409, and unexpected errors to a generic 500 response.

## 5. Code walkthrough by feature

### Authentication

In `src/modules/auth/auth.routes.js`, `POST /register` checks name/email/password, hashes the password using `bcrypt.hash(..., 12)`, then inserts the lawyer with a parameterized query. `ON CONFLICT(email) DO NOTHING` makes duplicate emails return 409. The response includes only `id`, `name`, and `email`, not the password hash.

`POST /login` looks up the normalized email, compares the submitted password with `bcrypt.compare`, and returns a JWT whose subject is the lawyer ID. The token uses HS256 and expires after one hour. `src/middlewares/auth.js` verifies the token and extracts its subject. Every protected repository query receives `req.lawyerId`, so the route does not trust a client-supplied owner ID.

The auth router applies an in-memory limit of 10 requests per minute to both auth endpoints.

### Shared client and case CRUD

`client.routes.js` and `case.routes.js` define GET/POST collection routes and GET/PATCH/DELETE `/:id` routes. Their `router.param('id', ...)` callbacks accept only positive 32-bit integer IDs.

`client.controller.js` and `case.controller.js` call `controllers(repo, fields, required)`:

- The `fields` arrays in each repository are allowlists of accepted request-body keys.
- `valid()` rejects missing/empty bodies, arrays, unknown keys, and blank required values. It requires `name` on client creation and `case_number` on case creation.
- `repository()` scopes list/get/update/delete to `lawyer_id`; create attaches that ID itself.
- Values are passed as PostgreSQL parameters. Only table/column identifiers come from code-defined field lists.
- Search is implemented for clients (`name` or `village` with `ILIKE`); case listing has no server-side search.

Successful creates return 201 and a database row. Reads and updates return JSON rows; deletes return 204. A missing row returns 404.

### Case lookup and import

`src/modules/cases/case.routes.js` puts `/external/:cnr` and `/import/:cnr` before `/:id`, so the static `external` and `import` segments are not treated as case IDs. Both share a 5-per-minute rate limiter.

`fetchCaseByCNR()` in `src/integrations/ecourts/ecourts.service.js`:

1. Requires exactly 16 uppercase alphanumeric characters.
2. Requires `ECOURTS_API_KEY`.
3. Calls the provider's case endpoint with a Bearer API key and a 30-second timeout.
4. Converts non-2xx responses to 502 and checks that the returned `courtCaseData.cnr` matches the requested CNR.

The preview route returns that provider object. The import route first requires `{ "confirm": true }`; then `importCase()` in `case.repository.js`:

1. Acquires one DB connection and starts a transaction.
2. Inserts the case, or updates it on the `(lawyer_id, cnr_number)` conflict.
3. Deletes existing eCourts-sourced hearing/order rows for that case, then inserts the provider's current rows.
4. Commits and returns the case row. If any step throws, it rolls back and rethrows.

This upsert does not overwrite manual hearing/order rows (`source` is filtered to `ecourts`). A re-import may call the provider and consume credits.

### Diary, hearings, and orders

`src/modules/diary/diary.routes.js` handles `GET /api/diary?date=YYYY-MM-DD` directly. It validates the date's string shape, then queries cases for the authenticated lawyer whose `next_hearing_date` matches and whose status is not `DISPOSED`/`Disposed`. It returns selected case fields and uses `COALESCE` to fall back from `party_name` to petitioners/respondents. It is not a historical hearing search.

The hearing and order route files expose only GET. Each controller calls its repository; each repository joins to `cases` and filters by both case ID and owner ID. There are no API routes to create, edit, or delete individual hearing/order records.

## 6. Implemented behavior versus recommendations

**Implemented:** account registration/login, one-hour JWT auth, lawyer-scoped client/case operations, a date-specific upcoming diary, read-only hearing/order lists, and eCourts case preview/import.

**Not implemented:** lawyer identity verification, manual hearing/order write routes, pagination, a historical diary, automatic provider sync, PDF download, audit trail, production hardening, or a backend test suite. These are not implied by the frontend or this guide.
