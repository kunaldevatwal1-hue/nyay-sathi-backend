import 'dotenv/config';
import pg from 'pg';

// Reuse one PostgreSQL connection pool across route handlers and repositories.
export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
