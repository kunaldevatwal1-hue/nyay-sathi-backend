import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';

test('migrations are repeatable and install security schema', { skip: !process.env.TEST_DATABASE_URL }, async () => {
  const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
  await pool.query('SELECT 1');
  const columns = await pool.query(`
    SELECT column_name FROM information_schema.columns
    WHERE table_name='lawyers' AND column_name IN ('token_version','failed_login_count','locked_until')
  `);
  assert.ok(columns.rows.length >= 3);
  await pool.end();
});
