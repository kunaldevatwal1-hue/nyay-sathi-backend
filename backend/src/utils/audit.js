import { pool } from '../config/db.js';

export async function audit(lawyerId, action, entity, entityId, req) {
  await pool.query(
    `INSERT INTO audit_logs(lawyer_id,action,entity_type,entity_id,metadata,ip_address,ts)
     VALUES($1,$2,$3,$4,'{}'::jsonb,$5,now())`,
    [lawyerId, action, entity, entityId ?? null, req?.ip?.slice(0,100) || null]
  );
}
