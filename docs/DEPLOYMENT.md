# Deployment

1. Copy `.env.example` to `.env` and replace every placeholder.
2. Start PostgreSQL and migrate: `docker compose run --rm backend npm run migrate`.
3. Start the stack: `docker compose up -d --build`.
4. Verify `http://localhost/healthz` and `/readyz`.
5. Configure a real DNS hostname and TLS in `Caddyfile` or your hosting proxy.
6. Back up PostgreSQL volumes regularly and restore them into a separate database before a production restore.
7. For rollback, retain the prior image tags and stop the new containers, restore the prior images, and only restore a migration if separately planned.
