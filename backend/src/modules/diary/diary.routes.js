import { Router } from 'express';
import { pool } from '../../config/db.js';
const router = Router();
router.get('/', async (req, res) => {
  const { date } = req.query;
  // This endpoint is a date-specific upcoming list, not a historical hearing search.
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.sendStatus(400);
  res.json(
    (
      await pool.query(
        `SELECT
          id,
          cnr_number,
          case_number,
          court_name,
          COALESCE(
            party_name,
            array_to_string(petitioners, ', ') || ' vs ' || array_to_string(respondents, ', ')
          ) AS party_name,
          last_hearing_date AS previous_date,
          case_stage,
          next_hearing_date
        FROM cases
        WHERE lawyer_id = $1
          AND deleted_at IS NULL
          AND next_hearing_date = $2
          AND case_status NOT IN ('DISPOSED', 'Disposed')`,
        [req.lawyerId, date]
      )
    ).rows
  );
});
export default router;
