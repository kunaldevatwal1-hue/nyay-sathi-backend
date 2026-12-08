import 'dotenv/config';
import app from './app.js';
import { pool } from './config/db.js';

// Fail early when required configuration is missing or the database is unreachable.
if (
  !process.env.DATABASE_URL ||
  !process.env.JWT_SECRET ||
  process.env.JWT_SECRET.length < 32 ||
  process.env.JWT_SECRET.startsWith('replace_')
)
  throw Error('Configure DATABASE_URL and a strong JWT_SECRET');
await pool.query('SELECT 1');

// Bind to loopback; expose the service through a trusted local proxy when needed.
app.listen(Number(process.env.PORT || 3000), '127.0.0.1', () =>
  console.log('Nyay Sathi running locally')
);
