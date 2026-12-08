import { pool } from '../../config/db.js';
export async function list(owner, id) {
  // Join through cases so a caller can only read hearings for their own case.
  return (
    await pool.query(
      `SELECT h.*
      FROM hearings h
      JOIN cases c ON c.id = h.case_id
      WHERE c.lawyer_id = $1 AND c.id = $2
      ORDER BY h.id`,
      [owner, id]
    )
  ).rows;
}
