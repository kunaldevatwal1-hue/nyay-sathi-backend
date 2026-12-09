import { repository } from '../../utils/crud.js';
export const fields = [
  'client_id',
  'cnr_number',
  'case_number',
  'case_type',
  'court_name',
  'party_name',
  'case_status',
  'case_stage',
  'next_hearing_date',
  'judge_name',
  'case_category',
  'facts',
  'legal_provisions',
  'case_notes',
  'archived_at',
];
export default repository('cases', fields);
import { pool } from '../../config/db.js';
export async function importCase(owner, d) {
  const db = await pool.connect();
  try {
    // Keep the case and its imported hearing/order records in sync as one operation.
    await db.query('BEGIN');
    // Re-importing the same CNR refreshes its record instead of creating a duplicate.
    const {
      rows: [c],
    } = await db.query(
      `INSERT INTO cases (
        lawyer_id,
        cnr_number,
        case_number,
        case_type,
        court_name,
        petitioners,
        respondents,
        case_status,
        case_stage,
        filing_date,
        registration_date,
        last_hearing_date,
        next_hearing_date,
        decision_date,
        acts_and_sections,
        raw_data,
        last_synced_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, now())
      ON CONFLICT (lawyer_id, cnr_number)
      DO UPDATE SET
        case_number = excluded.case_number,
        case_type = excluded.case_type,
        court_name = excluded.court_name,
        petitioners = excluded.petitioners,
        respondents = excluded.respondents,
        case_status = excluded.case_status,
        case_stage = excluded.case_stage,
        filing_date = excluded.filing_date,
        registration_date = excluded.registration_date,
        last_hearing_date = excluded.last_hearing_date,
        next_hearing_date = excluded.next_hearing_date,
        decision_date = excluded.decision_date,
        acts_and_sections = excluded.acts_and_sections,
        raw_data = excluded.raw_data,
        last_synced_at = now()
      RETURNING *`,
      [
        owner,
        d.cnr,
        d.registrationNumber ?? d.caseNumber,
        d.caseType,
        d.courtName,
        d.petitioners,
        d.respondents,
        d.caseStatus,
        d.purpose,
        d.filingDate,
        d.registrationDate,
        d.lastHearingDate,
        d.caseStatus === 'DISPOSED' ? null : d.nextHearingDate,
        d.decisionDate,
        d.actsAndSections,
        JSON.stringify(d),
      ]
    );
    // Replace only eCourts-sourced rows so any separately maintained records remain intact.
    await db.query(
      `DELETE FROM hearings
      WHERE case_id = $1 AND source = 'ecourts'`,
      [c.id]
    );
    const hearings = (d.historyOfCaseHearings ?? []).slice(0, 500);
    if (hearings.length) {
      await db.query(
        `INSERT INTO hearings (case_id, business_date, hearing_date, judge_name, purpose, source)
         SELECT $1, business_date, hearing_date, judge_name, purpose, 'ecourts'
         FROM UNNEST($2::date[], $3::date[], $4::text[], $5::text[])
           AS h(business_date, hearing_date, judge_name, purpose)`,
        [
          c.id,
          hearings.map(h => h.businessOnDate || null),
          hearings.map(h => h.hearingDate || null),
          hearings.map(h => String(h.judge || '').slice(0, 200)),
          hearings.map(h => String(h.purposeOfListing || '').slice(0, 500)),
        ]
      );
    }
    await db.query(
      `DELETE FROM court_orders
      WHERE case_id = $1 AND source = 'ecourts'`,
      [c.id]
    );
    const orders = [...(d.judgmentOrders ?? []), ...(d.interimOrders ?? [])].slice(0, 500);
    if (orders.length) {
      await db.query(
        `INSERT INTO court_orders (case_id, order_date, order_type, order_url, source)
         SELECT $1, order_date, order_type,
                CASE WHEN order_url LIKE 'https://%' THEN order_url ELSE NULL END,
                'ecourts'
         FROM UNNEST($2::date[], $3::text[], $4::text[])
           AS o(order_date, order_type, order_url)`,
        [
          c.id,
          orders.map(o => o.orderDate || null),
          orders.map(o => String(o.orderType || '').slice(0, 100)),
          orders.map(o => {
            const url = typeof o.orderUrl === 'string' ? o.orderUrl : '';
            return url.startsWith('https://') ? url.slice(0, 2048) : null;
          }),
        ]
      );
    }
    await db.query('COMMIT');
    return c;
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  } finally {
    db.release();
  }
}
