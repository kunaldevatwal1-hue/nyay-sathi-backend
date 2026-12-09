import { pool } from '../../config/db.js';
export async function list(owner, id) {
  const owned = await pool.query(
    'SELECT id FROM cases WHERE lawyer_id=$1 AND id=$2 AND deleted_at IS NULL',
    [owner, id]
  );
  if (!owned.rowCount) {
    const error = new Error('Case not found');
    error.status = 404;
    throw error;
  }
  // Join through cases so a caller can only read orders for their own case.
  return (
    await pool.query(
      `SELECT h.*
      FROM court_orders h
      JOIN cases c ON c.id = h.case_id
      WHERE c.lawyer_id = $1 AND c.id = $2 AND c.deleted_at IS NULL
      ORDER BY h.id`,
      [owner, id]
    )
  ).rows;
}
