import 'dotenv/config';
import pg from 'pg';

// Reuse one PostgreSQL connection pool across route handlers and repositories.
export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: Number(process.env.DB_POOL_MAX ?? 10),
  idleTimeoutMillis: Number(process.env.DB_IDLE_TIMEOUT_MS ?? 30000),
  connectionTimeoutMillis: Number(process.env.DB_CONNECTION_TIMEOUT_MS ?? 5000),
  statement_timeout: Number(process.env.DB_STATEMENT_TIMEOUT_MS ?? 15000),
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: true } : false,
});
pool.on('error', error => {
  console.error(JSON.stringify({ level: 'error', message: 'Unexpected PostgreSQL pool error', error: error.message }));
});
