import { pool } from '../src/config/db.js';
import { readdir, readFile } from 'node:fs/promises';
const db = await pool.connect();
try {
  // Keep the migration ledger and schema changes in one transaction.
  await db.query('BEGIN');
  // Serialize concurrent migrators so each migration runs only once.
  await db.query('SELECT pg_advisory_xact_lock(81234)');
  await db.query('CREATE TABLE IF NOT EXISTS schema_migrations(name TEXT PRIMARY KEY)');
  for (const name of (await readdir(new URL('./migrations/', import.meta.url))).sort()) {
    if (!name.endsWith('.sql')) continue;
    if ((await db.query('SELECT 1 FROM schema_migrations WHERE name=$1', [name])).rowCount)
      continue;
    await db.query(await readFile(new URL('./migrations/' + name, import.meta.url), 'utf8'));
    await db.query('INSERT INTO schema_migrations VALUES($1)', [name]);
    console.log(name);
  }
  await db.query('COMMIT');
} catch (e) {
  await db.query('ROLLBACK');
  console.error(e.message);
  process.exitCode = 1;
} finally {
  db.release();
  await pool.end();
}
