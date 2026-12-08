# Nyay Sathi interview preparation

Answers below are based on the code currently in this repository. When an answer describes a recommended improvement, it is labelled as such rather than presented as implemented.

## Concepts and design decisions

| Concept / technology | How this project uses it | Why it fits this MVP |
|---|---|---|
| Node.js ES modules | Source files use `import`/`export`; `package.json` sets `"type": "module"`. | Enables modern JavaScript module syntax and top-level `await` in the migration runner/server. |
| Express 5 | `src/app.js` composes middleware and routers; `src/server.js` starts listening. | Lightweight HTTP routing and middleware composition. Express 5 forwards rejected async route promises to error middleware. |
| PostgreSQL | Relational tables, foreign keys, unique constraints, date fields, arrays, and JSONB. | Fits linked lawyer/client/case/hearing/order data and supports constraints and transactions. |
| `pg` Pool | One shared pool is exported from `src/config/db.js`. | Reuses connections rather than opening a new TCP connection for every query. |
| Parameterized SQL | User values are sent separately from SQL text in repositories/routes. | Avoids treating user-provided values as SQL syntax. Table/column identifiers in the generic CRUD helper are selected from code-defined allowlists. |
| bcrypt | Passwords are hashed at registration and checked at login. | Stores a slow password hash instead of plaintext. |
| JWT | Login signs an HS256 token with lawyer ID as `sub` and one-hour expiry. | Statelessly identifies the caller on protected requests. |
| Middleware | Auth runs before client/case/diary/hearing/order routers. | Shared authentication and owner identity are applied consistently. |
| Repository/controller separation | Controllers handle HTTP responses; repositories handle SQL. CRUD uses shared factories. | Keeps route wiring, request/response behavior, and persistence responsibilities distinguishable. |
| SQL migrations | Ordered `.sql` files are applied once and tracked in `schema_migrations`. | Makes schema setup repeatable and records what has run. |
| PostgreSQL transactions | The eCourts importer groups case and provider-record updates in one transaction. | Prevents a partially refreshed case if a write fails midway. |
| External API integration | The eCourts service validates CNR and provider response, and uses an API key. | Isolates external provider details from the general CRUD code. |
| Rate limiting | Auth endpoints: 10/minute; eCourts routes: 5/minute. | Limits repeated auth attempts and potentially credit-consuming calls. The current store is in-memory. |

## Strengths and limitations

**Strengths already present**

- Authenticated data routes pass the verified lawyer ID into persistence queries.
- Cases can only link to a client under the same lawyer due to the composite foreign key.
- SQL values are parameterized; field/table identifiers in the shared repository come from application-defined lists.
- Passwords are bcrypt-hashed, JWTs expire, and common input/constraint errors are mapped to client statuses.
- eCourts imports use one transaction and only replace rows marked `source = 'ecourts'`.
- Migrations are ordered, recorded, transactional, and protected against concurrent runners with an advisory lock.

**Limitations / recommended improvements (not currently implemented)**

- No lawyer identity verification; registration only checks basic name/email/password shape.
- No backend automated test suite or test script was found.
- No request schema library or strict type validation for every optional field.
- No custom JSON not-found handler, pagination, audit log, historical diary, manual hearing/order write routes, or automatic eCourts sync.
- eCourts network/timeout exceptions may surface as generic 500 responses; explicit upstream timeout/network mapping would be clearer.
- Hearing/order route IDs do not get the same explicit integer validation as client/case IDs.
- Rate limiting uses an in-memory default store; a multi-instance deployment would need shared storage and proxy/IP configuration.
- Production concerns such as TLS termination, security headers, backups, retention, alerting, and secret rotation require deployment-level design.
- The frontend stores its JWT in browser storage; XSS prevention is especially important if using that frontend with real records.

## 40 project-specific interview questions and answers

### Architecture and startup

1. **What does `src/app.js` do?**  
   It creates the Express application, installs JSON parsing, exposes `GET /`, mounts public auth routes, mounts the practice-data routers behind `auth`, and registers the final error handler. It does not start a network listener.

2. **Why is there a separate `src/server.js`?**  
   It is the process entry point: it loads environment variables, validates required configuration, checks PostgreSQL with `SELECT 1`, then calls `app.listen`. Keeping this separate also lets code import the app without automatically opening a port.

3. **What happens when the backend starts?**  
   `server.js` imports `dotenv/config`, the database module creates a pool, startup checks `DATABASE_URL` and `JWT_SECRET`, runs a database probe, and only then binds to `127.0.0.1` using `PORT` or 3000.

4. **Why bind to `127.0.0.1`?**  
   The service is intentionally local/loopback-bound. To expose it beyond the host, a trusted reverse proxy or other deployment design is needed; changing the bind address is not currently part of the app.

5. **How does the Express app receive JSON?**  
   `express.json({ limit: '100kb' })` in `src/app.js` parses JSON request bodies and limits their size. It does not validate every field's type or business meaning.

6. **How is the backend organized?**  
   Routers declare endpoints, controllers translate request data into repository calls/responses, repositories run SQL, middleware handles shared concerns, and `app.js` composes them.

### Authentication and ownership

7. **How does registration store a password?**  
   `POST /api/auth/register` in `auth.routes.js` validates basic fields, calls `bcrypt.hash(password, 12)`, and inserts the hash into `password_hash`; it returns only ID, name, and email.

8. **How does login authenticate a user?**  
   It normalizes the email, selects the lawyer row, checks the submitted password with `bcrypt.compare`, and returns a JWT only when the comparison succeeds.

9. **What is in the JWT?**  
   It has an empty JSON payload plus a standard subject (`sub`) containing the lawyer ID, an HS256 signature, and a one-hour expiry. The secret comes from `JWT_SECRET`.

10. **How do protected routes identify their owner?**  
    `src/middlewares/auth.js` reads the Bearer token, verifies it with HS256, converts `sub` to a safe integer, and assigns it to `req.lawyerId`.

11. **Why does the repository receive `req.lawyerId`?**  
    That is the tenant boundary. List/get/update/delete queries filter by `lawyer_id`; callers do not choose an owner ID in the request body.

12. **Are all endpoints protected?**  
    No. `GET /` and `/api/auth` are public. The `/api/clients`, `/api/cases`, `/api/hearings`, `/api/orders`, and `/api/diary` routers are mounted behind auth in `app.js`.

13. **How is cross-lawyer client linking prevented?**  
    The cases table has a composite foreign key from `(client_id, lawyer_id)` to the client's `(id, lawyer_id)`. Repository reads are also scoped by the owner.

14. **What rate limits exist?**  
    `auth.routes.js` applies 10 requests/minute to both auth routes. `case.routes.js` applies 5/minute to both eCourts routes. The default limiter store is in-memory.

15. **What is a limitation of the current auth design?**  
    Registration does not verify lawyer identity; JWT revocation/refresh is not implemented; rate-limit state is not shared across instances. These are current limitations, not implemented features.

### CRUD and SQL

16. **How does `controllers()` in `src/utils/crud.js` reduce duplication?**  
    It creates common list/get/create/update/remove handlers for both clients and cases, parameterized by a repository, allowed fields, and required fields.

17. **How does the CRUD helper validate bodies?**  
    It requires a non-empty object (not an array), rejects keys outside the supplied `fields`, requires create-time mandatory fields to be nonblank strings, and rejects blank required fields when they are supplied in updates.

18. **How does generic CRUD avoid SQL injection?**  
    User values are passed as `$1`, `$2`, etc. Table and column identifiers are interpolated, but they are supplied by the code-defined repositories and field lists, not directly by request data.

19. **What does `repository.list()` return?**  
    It returns rows for one lawyer ordered by descending ID. For clients only, a search term adds a case-insensitive name/village match. Case list has no server-side search.

20. **What is the difference between HTTP 400 and 409 in this API?**  
    The app maps common PostgreSQL input/type/date errors to 400 and common foreign-key/unique conflicts to 409. Controllers also use 400 for invalid bodies and 404 for missing owned rows.

21. **What does a PATCH with an empty body do?**  
    The shared validator rejects it with 400. The repository also returns null when no recognized field is present.

22. **How are database values returned to callers?**  
    Repository operations use `RETURNING *` for writes, and the generic handlers serialize the returned row with JSON. Case rows therefore include `raw_data`.

23. **What prevents a client from updating another lawyer's record by guessing its ID?**  
    The UPDATE/DELETE/GET SQL includes both the record ID and `lawyer_id`; an ID from another lawyer does not match and appears not found.

24. **Why is there no transaction around each CRUD request?**  
    Each shared CRUD operation is one SQL statement, so PostgreSQL applies it atomically. The multi-statement eCourts import needs an explicit transaction.

### eCourts, diary, and relational data

25. **What does `fetchCaseByCNR()` validate?**  
    It checks for exactly 16 uppercase alphanumeric characters, checks `ECOURTS_API_KEY`, requests the provider endpoint with a 30-second timeout, checks the HTTP status, and verifies the returned CNR matches the request.

26. **Why are the eCourts routes registered before `/:id`?**  
    `/external/:cnr` and `/import/:cnr` are static subroutes. Registering them before `/:id` makes the intended route matching clear and prevents those path segments from being treated as record IDs.

27. **What does the import transaction protect?**  
    The case upsert and deletion/recreation of eCourts-sourced hearing/order rows commit together. A failure before commit triggers rollback so a half-refreshed import is not left behind.

28. **What does `ON CONFLICT (lawyer_id, cnr_number)` do?**  
    It inserts a new case for that lawyer/CNR or updates the existing case row. The same CNR may exist for different lawyers because uniqueness is scoped to the lawyer.

29. **Does re-import overwrite manual hearing/order rows?**  
    It deletes only rows with `source = 'ecourts'` before inserting the provider's current rows. Rows with another source are not targeted.

30. **What does the diary endpoint mean by a date?**  
    It selects non-disposed cases for the authenticated lawyer whose `next_hearing_date` equals the requested date. It is not a historical hearing search.

31. **Why does the diary query use `COALESCE`?**  
    It returns `party_name` when present; otherwise it creates a display fallback by joining petitioners and respondents arrays with “vs”.

32. **How are hearing and order rows authorized?**  
    Their repositories join to `cases` and filter on `c.lawyer_id` plus the requested case ID. The API only has read routes for these records.

33. **What happens when a case is deleted?**  
    Its `hearings` and `court_orders` rows are removed by PostgreSQL's `ON DELETE CASCADE` constraints. This is why case deletion is destructive and should only be tested on QA data.

### Migrations, errors, and testing

34. **How does `database/migrate.js` avoid applying migrations twice?**  
    It sorts filenames, checks each against `schema_migrations`, skips names already recorded, executes pending SQL, then records each name.

35. **Why use a PostgreSQL advisory lock in the migration runner?**  
    `pg_advisory_xact_lock(81234)` serializes concurrent migration processes so two runners do not apply the same pending migration simultaneously.

36. **Why wrap migrations in a transaction?**  
    Schema changes and ledger updates commit together. If a migration fails, the runner rolls back the transaction so the ledger does not claim incomplete work succeeded.

37. **What does the global error handler expose?**  
    It maps common database codes to client-friendly 400/409 responses and returns a generic “Internal server error” for status 500, rather than exposing unexpected exception details.

38. **What happens for an unknown URL?**  
    There is no custom JSON 404 middleware. Express sends its default not-found response, which may be HTML; a consistent JSON 404 handler is a recommended improvement.

39. **What automated tests exist today?**  
    No backend test files or `test` script were found. Syntax, dependency resolution, root-route smoke, database connectivity, and migration-ledger checks were verified, but authenticated endpoint integration tests were not run.

40. **How would you safely improve test coverage?**  
    Add isolated integration tests using a disposable PostgreSQL database, two synthetic lawyer accounts, and a stubbed eCourts provider. Cover authentication, validation, owner isolation, CRUD, import upsert, and forced transaction rollback. Never use production records or provider calls for routine tests.
