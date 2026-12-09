# Security

- Every practice-data query is scoped by the authenticated lawyer ID.
- SQL values are parameterized; request bodies use Zod schemas and unknown fields are rejected.
- Refresh cookies are HttpOnly, Secure in production, and SameSite=Strict.
- Audit logs record action/entity/identity metadata only, never request bodies or PII.
- Deployment must use HTTPS, rotate JWT secrets, restrict PostgreSQL network access, and test backups.
- India's DPDP Act 2023 needs legal review before production data handling. Retention and incident-response policies must be approved by the owner.
