# Nyay Sathi API and Postman testing guide

This guide documents the routes currently registered in `backend/src/app.js` and their route modules. It does not describe hypothetical endpoints. Use a disposable local development database and synthetic data for all write/delete tests; never run destructive tests against production.

## 1. Postman setup

1. Start PostgreSQL and the backend using the setup in `README.md`.
2. Import `NyaySathi.postman_collection.json` and `NyaySathi.postman_environment.json`.
3. Select the **Nyay Sathi Local QA** environment. Set `baseUrl` if the server is not on `http://127.0.0.1:3000`.
4. Enter a test-only password of at least 10 characters in `qaPassword`. Do not save a real password in an exported environment.
5. Run requests in their numbered order. The collection saves `token`, `tokenB`, `clientId`, and `caseId` from successful responses.
6. eCourts preview/import requests are gated off by default. Set `enableEcourtsTests` to `true` only after adding an authorized CNR and accepting that provider calls may consume credits.
7. DELETE requests are gated off by default. Set `allowDestructiveTests` to `true` only for an isolated QA database, then run the cleanup folder yourself.

### Common headers

Protected requests require:

```http
Authorization: Bearer {{token}}
```

Use `Bearer {{tokenB}}` for lawyer B in isolation tests. JSON POST/PATCH requests require:

```http
Content-Type: application/json
```

The public endpoints are `GET /`, `POST /api/auth/register`, and `POST /api/auth/login`. All other routes are behind the auth middleware.

## 2. Endpoint reference and manual tests

`{{baseUrl}}` defaults to `http://127.0.0.1:3000`. Path IDs below are decimal PostgreSQL IDs. `{{clientId}}` and `{{caseId}}` are saved by the collection after creation.

### Service and authentication

| API / purpose | Method and URL | Body / parameters | Success | Manual Postman check |
|---|---|---|---|---|
| API liveness message | `GET {{baseUrl}}/` | No body or auth | 200: `{"message":"Nyay Sathi API"}` | Send without auth; confirm status and JSON message. |
| Register a lawyer | `POST {{baseUrl}}/api/auth/register` | `{"name":"QA Advocate","email":"unique@example.test","password":"qa-password-123","bar_number":"QA-001"}`. `bar_number` is optional; password must be 10+ characters and at most 72 bytes. | 201: `{"id":1,"name":"QA Advocate","email":"unique@example.test"}` | Use a unique synthetic email. Check that the response contains no password/hash. |
| Log in | `POST {{baseUrl}}/api/auth/login` | `{"email":"unique@example.test","password":"qa-password-123"}` | 200: `{"token":"<JWT>"}` | Save token to `token`; send a protected request with it. |

Auth validation: malformed registration returns 400 with a message; duplicate email returns 409. Invalid login credentials return 401. Missing/non-string login fields return 400. Register/login share a limit of 10 requests per minute.

### Clients

| API / purpose | Method and URL | Body / parameters | Success | Manual Postman check |
|---|---|---|---|---|
| List clients | `GET {{baseUrl}}/api/clients` | No body; Bearer token | 200: array of client rows | Confirm each row belongs to the logged-in lawyer. |
| Search clients | `GET {{baseUrl}}/api/clients?search=Ram` | `search` matches name or village, case-insensitively | 200: filtered array | Try a known name/village fragment and a non-match. |
| Create client | `POST {{baseUrl}}/api/clients` | `{"name":"QA Client","phone":"9000000000","village":"Rampur","address":"Test address"}`. Only `name` is required. | 201: client row | Save returned `id` as `clientId`. |
| Get client | `GET {{baseUrl}}/api/clients/{{clientId}}` | No body | 200: client row | Try another valid ID or a non-existent ID; expect 404. |
| Update client | `PATCH {{baseUrl}}/api/clients/{{clientId}}` | Example: `{"phone":"9111111111"}`. Allowed keys: `name`, `phone`, `village`, `address`. | 200: updated client row | Verify the changed value with a follow-up GET. |
| Delete client | `DELETE {{baseUrl}}/api/clients/{{clientId}}` | No body | 204, no response body | Only use a QA record. Collection request is in the gated cleanup folder. |

Unknown body fields, empty bodies, or a blank `name` on creation/update return 400. Client IDs must be positive 32-bit integers; malformed IDs return 400. A valid but missing or other-lawyer ID returns 404.

### Cases

| API / purpose | Method and URL | Body / parameters | Success | Manual Postman check |
|---|---|---|---|---|
| List cases | `GET {{baseUrl}}/api/cases` | No body | 200: array of full case rows | Confirm list is scoped to the logged-in lawyer. |
| Create manual case | `POST {{baseUrl}}/api/cases` | `{"case_number":"QA/1/2026","client_id":{{clientId}},"case_type":"Civil","court_name":"QA Court","party_name":"QA petitioner vs QA respondent","case_status":"PENDING","case_stage":"Filing","next_hearing_date":"2026-12-15"}`. `case_number` is required; other allowed keys are `client_id`, `cnr_number`, `case_type`, `court_name`, `party_name`, `case_status`, `case_stage`, `next_hearing_date`. | 201: full case row | First create a client; save returned case `id` as `caseId`. |
| Get case | `GET {{baseUrl}}/api/cases/{{caseId}}` | No body | 200: full case row | Verify the client link and case number. |
| Update case | `PATCH {{baseUrl}}/api/cases/{{caseId}}` | Example: `{"case_stage":"Arguments"}`; body must contain at least one allowed key. | 200: updated case row | Follow with GET to verify. |
| Delete case | `DELETE {{baseUrl}}/api/cases/{{caseId}}` | No body | 204, no response body | **Destructive:** case deletion cascades to its hearing and order rows. Only use QA data. |
| Preview eCourts case | `GET {{baseUrl}}/api/cases/external/{{cnr}}` | `cnr` must be 16 uppercase alphanumeric characters | 200: provider `courtCaseData` object | Manually enable the gated request and use an authorized test CNR. It may consume credits. |
| Import/refresh eCourts case | `POST {{baseUrl}}/api/cases/import/{{cnr}}` | `{"confirm":true}` | 200: full inserted/updated case row | Confirm ownership before importing. Repeating refreshes the same lawyer/CNR record and replaces eCourts-sourced hearing/order rows. |

Invalid case bodies/IDs return 400. Missing or other-lawyer cases return 404. Invalid client references and unique constraints can return 409. A CNR lookup with invalid format returns 400; missing provider key returns 503; provider HTTP/response failures return 502. The two eCourts routes share a 5-requests-per-minute limit. An import without `{"confirm":true}` returns 400 before calling the provider.

### Diary, hearings, and orders

| API / purpose | Method and URL | Body / parameters | Success | Manual Postman check |
|---|---|---|---|---|
| Date-specific cause list | `GET {{baseUrl}}/api/diary?date=2026-12-15` | `date` query parameter in `YYYY-MM-DD` form | 200: array of case summaries for that lawyer/date | Set a case's next hearing date to the query date, then try that date. This is not a historical diary. |
| Case hearing history | `GET {{baseUrl}}/api/hearings/{{caseId}}` | No body | 200: array of hearing rows | Manual DB-created cases normally return `[]`; eCourts imports may populate it. |
| Case court orders | `GET {{baseUrl}}/api/orders/{{caseId}}` | No body | 200: array of order rows | Manual DB-created cases normally return `[]`; eCourts imports may populate it. |

Diary dates with the wrong string format return 400. Hearings/orders have no API write routes. A case ID the lawyer does not own produces an empty array for these two list endpoints; their SQL joins are owner-scoped. The route parameter itself is not validated like client/case `:id`.

### Common response/error behavior

| Status | Meaning in this backend |
|---|---|
| 200 | Successful read, login, update, diary result, eCourts preview, or eCourts import. |
| 201 | Successful lawyer/client/case creation. |
| 204 | Successful deletion; no JSON body. |
| 400 | Invalid body/ID/date/CNR or common PostgreSQL input error. |
| 401 | Missing/invalid/expired JWT, or invalid login credentials. |
| 404 | Resource not found or not owned by the current lawyer. |
| 409 | Duplicate email or database constraint conflict. |
| 429 | Rate limit exceeded. |
| 500 | Unexpected internal error; response message is generic. |
| 502/503 | eCourts provider failure or missing provider API key. |

The app does not define a custom 404 JSON handler for unknown paths, so Express's default not-found response may be HTML. JSON parser errors use Express/body-parser status codes.

## 3. Safe data-isolation tests

The collection has a two-lawyer flow:

1. Register and log in lawyer A; create a QA client and case.
2. Register and log in lawyer B; the collection captures `tokenB`.
3. With lawyer B's token, request A's client and case IDs. Both should return 404.
4. With lawyer B's token, list cases/clients and diary. A's records must not appear.
5. With B's token, request A's hearings/orders. The current endpoints return `200 []`.

Use a unique test email for each run. Avoid executing these writes against a shared or production database.

## 4. Verify database writes safely

Use read-only SQL in `psql` against the disposable QA database. Substitute IDs from Postman; do not query or print password hashes or `raw_data` unnecessarily.

```sql
SELECT id, lawyer_id, name, phone, village
FROM clients
WHERE id = <client_id>;

SELECT id, lawyer_id, client_id, cnr_number, case_number, case_status, next_hearing_date
FROM cases
WHERE id = <case_id>;

SELECT id, case_id, business_date, hearing_date, judge_name, purpose, source
FROM hearings
WHERE case_id = <case_id>
ORDER BY id;

SELECT id, case_id, order_date, order_type, source
FROM court_orders
WHERE case_id = <case_id>
ORDER BY id;
```

After an API update, repeat the corresponding SELECT. After a successful DELETE, confirm the client/case is absent; case child rows should also be gone because the schema has `ON DELETE CASCADE`. Do not run ad-hoc DELETE/UPDATE SQL against production.

## 5. eCourts refresh and rollback testing

### Duplicate and refresh behavior

In the QA environment only:

1. Use a valid authorized CNR and call preview.
2. Import with `{"confirm":true}`.
3. Call import again with the same CNR and lawyer token.
4. Check that the lawyer has one case for that CNR and that eCourts-sourced hearing/order rows reflect the latest provider response. Manually maintained rows (`source` other than `ecourts`) are intended to remain.

Provider lookups/imports may consume credits. Never test with a case unless you are authorized to access/import it.

### Transaction rollback

`importCase()` wraps the case upsert and child-row replacement in a PostgreSQL transaction. There is no built-in test failpoint. To verify rollback, use an isolated throwaway database and a valid CNR whose provider response contains at least one hearing; create a temporary PostgreSQL trigger on the QA `hearings` table that raises an exception on insert. Snapshot the case and child rows, run the import, expect a failed response, then verify the prior case and child rows are unchanged. Drop the temporary trigger/function afterward and discard the QA database.

Do not create a failure trigger, intentionally corrupt provider data, or test rollback on a shared/production database. If you need repeatable automated rollback testing, add a dedicated integration-test harness using a test database and controllable provider stub; that is a recommended improvement, not an existing feature.

## 6. Verified checks versus manual checks

**Verified in this workspace:** Node.js v25.8.2 is installed (the project setup expects Node 22+); every backend JS file passed `node --check`; dependencies resolved with `npm ls --depth=0`; Express `GET /` returned 200; PostgreSQL `SELECT 1` succeeded; environment presence/format checks passed without printing values; all five expected migration names were present in `schema_migrations`.

**Not executed:** authenticated CRUD requests, Postman collection run, eCourts provider calls, transaction-failure injection, or destructive cleanup. No backend automated test suite or test script is present. These require deliberate test records and should be run only against a disposable database.
