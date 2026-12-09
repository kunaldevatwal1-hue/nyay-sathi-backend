# Nyay Sathi Legal Document Generation - Postman Testing

This guide covers the imported Postman collection for the implemented legal document generation module.

The collection uses synthetic records only. It does not call any eCourts endpoint and does not require real client data.

## Files

- Collection: `postman/NyaySathi-LegalDocuments.postman_collection.json`
- Environment: `postman/NyaySathi-Development.postman_environment.json`

## Prerequisites

1. PostgreSQL must be running and `backend/.env` must contain a valid `DATABASE_URL` and JWT secret.
2. Run migrations and start the backend:

```bash
cd backend
npm install
npm run migrate
npm start
```

3. Import both JSON files in Postman.
4. Select **Nyay Sathi Development**.
5. Confirm `baseUrl` is `http://127.0.0.1:3000`.
6. Set `qaPassword` only if the environment's synthetic password is not acceptable. It must be at least 10 characters.
7. Set `templateFilePath` to a local `.pdf` or `.docx` synthetic file if you want the multipart template upload test to upload a real file.
8. Set `supportingDocumentPath` to a local synthetic `.txt`, `.pdf`, `.docx`, `.jpg`, or `.png` file before running document upload.

For PDFs and DOCX files, `Puppeteer` and the Node dependencies must be available in the backend environment. The collection verifies HTTP responses but does not inspect the binary payload formatting.

## Collection Runner

1. Open **Nyay Sathi - Legal Document Generation**.
2. Click **Run**.
3. Select **Nyay Sathi Development**.
4. Leave **Save responses** enabled if debugging is useful.
5. Run the full collection.
6. Run the requests sequentially. Do not enable parallel iteration because the collection extracts IDs after earlier requests.

The collection generates unique synthetic Lawyer A and Lawyer B email addresses during the registration request.

## Execution order

### 01 - Health and synthetic setup

- Checks PostgreSQL health through `/api/health`.
- Registers synthetic Lawyer A.
- Logs in Lawyer A and extracts `token`.
- Registers synthetic Lawyer B.
- Logs in Lawyer B and extracts `tokenB`.
- Creates a synthetic client and extracts `clientId`.
- Creates a synthetic Criminal case and extracts `caseId`.

No eCourts import request is included.

### 02 - Template management

- Lists templates and extracts a seeded Bail template ID as `starterTemplateId`.
- Creates a manual synthetic template and extracts `templateId`.
- Tests multipart template upload using the `file` field and JSON `data` field.
- Tests template details and placeholder extraction.
- Tests template PATCH and approval.
- Tests missing-name validation.
- Tests that seeded starter templates cannot be edited directly.

Multipart template body fields:

- `data`: JSON string with template properties.
- `file`: PDF, DOCX, JPG, or PNG file.

Accepted template MIME types are PDF, DOCX, JPEG, and PNG.

### 03 - Case documents and search

- Lists templates recommended for the case.
- Uploads supporting evidence using multipart field `files`.
- Optional text field `document_type` is accepted.
- Lists case documents.
- Searches extracted text using PostgreSQL full-text search.
- Downloads the uploaded document.
- Tests missing search text and missing uploaded files.

The document route accepts PDF, DOCX, plain text, JPEG and PNG. Maximum size is 25 MB per file and up to five files per request.

Set `supportingDocumentPath` to a real local synthetic file. A blank or missing attachment will make the upload test fail.

### 04 - Draft generation and missing fields

- Creates a draft from the seeded Bail template.
- Extracts `draftId`.
- Reads the draft and `field_sources`.
- Reads dynamic missing required fields.
- Verifies generation is blocked before required fields are supplied.
- Patches synthetic `case_facts`, `prayer_section`, and `legal_grounds`.
- Previews the HTML.
- Generates the reviewed draft.
- Tests invalid IDs and cross-lawyer draft creation.

The Bail starter template is a sample only. The collection does not treat it as an official or legally approved court format.

### 05 - PDF, DOCX, approval and revisions

- Calls `/render` to generate PDF and DOCX files.
- Downloads PDF and DOCX.
- Approves the draft.
- Lists revisions.
- Tests rejection of edits after approval.
- Tests unauthorized approval.
- Lists generated documents for the case.

Approved documents are immutable in the current implementation. The collection confirms that later PATCH requests return `409`.

### 06 - Ollama AI assistance

- Calls `POST /api/drafts/:id/ai-assist`.
- The test accepts `200` when Ollama returns valid structured JSON.
- The test accepts `503` when Ollama is unavailable and verifies the manual fallback message.
- Tests unauthorized AI access with Lawyer B.

Configure in `backend/.env`:

```env
OLLAMA_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen2.5:1.5b
```

AI is optional. Manual generation does not depend on Ollama.

### 07 - Cross-lawyer authorization and cleanup

- Tests Lawyer B cannot read Lawyer A's template, case documents or draft.
- Tests Lawyer B cannot download Lawyer A's document.
- Tests requests without a Bearer token return `401`.
- Tests an invalid template ID. The source implementation uses PostgreSQL integer validation and returns `400`.
- Deletes the synthetic uploaded document.
- Deletes the synthetic custom template.

## Automatic variables

The collection extracts these values:

| Variable | Source |
|---|---|
| `token` | Lawyer A login response `token` |
| `tokenB` | Lawyer B login response `token` |
| `lawyerAId` | Lawyer A registration `id` |
| `lawyerBId` | Lawyer B registration `id` |
| `clientId` | Client creation `id` |
| `caseId` | Case creation `id` |
| `templateId` | Manual template creation `id` |
| `starterTemplateId` | Bail starter from template list |
| `documentId` | First uploaded case document `id` |
| `draftId` | Draft creation `id` |
| `runId` | Collection-run timestamp |

## Expected status codes

| Operation | Expected |
|---|---|
| Health | `200` |
| Login/register/client/case | `200` or `201` |
| Template details/list/extract/patch/approve | `200` |
| Template creation | `201` |
| Template deletion/document deletion | `204` |
| Missing required fields | `400` |
| Missing template name/search query/file | `400` |
| Invalid template ID | `400` |
| Unauthorized/missing JWT | `401` |
| Starter template edit | `403` |
| Missing owner-owned resource | `404` |
| Cross-lawyer draft/template/document access | `404` |
| Draft edit after approval | `409` |
| Ollama unavailable or invalid provider response | `503` |

## Download tests

`GET /api/drafts/:id/download?format=pdf` requires a successfully rendered PDF.

`GET /api/drafts/:id/download?format=docx` requires a successfully rendered DOCX.

Unknown download formats are not explicitly validated by the source and fall back to PDF behavior. Tests should use only `pdf` or `docx`.

## Known incomplete or broken endpoints

No application logic was changed for this Postman task.

- `POST /api/cases/:id/documents` performs extraction synchronously before replying. Large documents may take longer than the HTTP timeout even though processing status and extraction records are intended to support asynchronous processing.
- Image OCR depends on external `tesseract` and Hindi/English language data. If unavailable, upload may return a completed document record with `processing_status: FAILED` while the multipart upload itself returns `201`.
- PDF rendering depends on downloadable/installed Puppeteer Chromium and local fonts. A missing Chromium or font environment can make `/render` return `500`.
- DOCX output is text and basic paragraphs; arbitrary uploaded DOCX layout is not fully preserved.
- The collection does not include a hearing creation endpoint because the source implementation has no manual hearing write route. `hearing_id` remains optional in draft creation.
- The collection does not include an MCP server test because MCP uses a local stdio process rather than HTTP endpoints.
- The collection does not test pgvector embeddings or an executable LangGraph graph because those services are not complete in the source implementation.
- Template starter approval should not be used as official court-format approval. The seed is marked `REVIEW_REQUIRED`.
- Invalid template route IDs return `400` from PostgreSQL input validation in the current implementation, not `404`.
- PDF and DOCX download endpoints return `404` with `{ "message": "Rendered PDF not available" }` or `{ "message": "Rendered DOCX not available" }` until rendering succeeds.

## Troubleshooting

- `401 Authentication required`: rerun Login Lawyer A or select the environment again.
- `404 Case not found`: rerun setup and confirm `caseId`.
- `404 Template not found`: rerun template setup and confirm `starterTemplateId`.
- `400 Valid case_id and template_id are required`: confirm both environment variables are numeric, not strings with quotes.
- Multipart no file: set a real local path in `templateFilePath` or `supportingDocumentPath`.
- AI `503`: Ollama is stopped, unreachable, or the model is not installed.
- PDF `500`: verify Puppeteer Chromium and Devanagari fonts.
