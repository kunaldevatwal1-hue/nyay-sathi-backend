# Implementation Decisions

- Registration always returns a generic success-style response to prevent email enumeration.
- Refresh tokens are random opaque values stored only as SHA-256 hashes. Rotating a token revokes its family on reuse.
- Access tokens expire after one hour and are pinned to HS256, issuer, and audience.
- Password reset remains disabled until an email provider is configured.
- Soft-deleted cases are excluded from normal queries and can be restored for a short Undo window.
- Unknown/untrusted court order URLs are discarded unless HTTPS.
