import { pool } from '../config/db.js';
import { z } from 'zod';
import { audit } from './audit.js';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD');
export const clientSchema = z.object({
  name: z.string().trim().min(1).max(200),
  phone: z.string().trim().max(30).optional(),
  village: z.string().trim().max(100).optional(),
  district: z.string().trim().max(100).optional(),
  address: z.string().trim().max(500).optional(),
  notes: z.string().trim().max(5000).optional(),
  archived_at: z.string().datetime().nullable().optional(),
}).strict();
export const caseSchema = z.object({
  client_id: z.number().int().positive().max(2147483647).optional(),
  cnr_number: z.string().regex(/^[A-Z0-9]{16}$/).optional(),
  case_number: z.string().trim().min(1).max(100),
  case_type: z.string().trim().max(100).optional(),
  court_name: z.string().trim().max(200).optional(),
  party_name: z.string().trim().max(300).optional(),
  case_status: z.string().trim().max(100).optional(),
  case_stage: z.string().trim().max(200).optional(),
  next_hearing_date: isoDate.optional().nullable(),
  judge_name: z.string().trim().max(200).optional(),
  case_category: z.string().trim().max(100).optional(),
  facts: z.string().trim().max(10000).optional(),
  legal_provisions: z.string().trim().max(5000).optional(),
  case_notes: z.string().trim().max(10000).optional(),
  archived_at: z.string().datetime().nullable().optional(),
}).strict();

function escapeLike(value) {
  return value.replace(/[\\%_]/g, char => `\\${char}`);
}

function pagination(query) {
  const limit = query.limit === undefined ? 50 : Number(query.limit);
  const offset = query.offset === undefined ? 0 : Number(query.offset);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100
    || !Number.isInteger(offset) || offset < 0) throw Object.assign(new Error('Invalid pagination'), { status: 400 });
  return { limit, offset };
}
// Table and column names come from module-defined allowlists; user values stay parameterized.
export function repository(table, fields) {
  return {
    async list(owner, search, query = {}) {
      const { limit, offset } = pagination(query);
      const params = [owner];
      const filters = [`lawyer_id = $1`];
      if (table === 'cases') filters.push('deleted_at IS NULL');
      if (typeof search === 'string' && search.length > 100) throw Object.assign(new Error('Search too long'), { status: 400 });
      if (search !== undefined && typeof search !== 'string') throw Object.assign(new Error('Search must be a string'), { status: 400 });
      if (typeof search === 'string' && search) {
        params.push(`%${escapeLike(search)}%`);
        if (table === 'clients') filters.push(`(name ILIKE $2 ESCAPE '\\' OR village ILIKE $2 ESCAPE '\\')`);
        else if (table === 'cases') filters.push(`(case_number ILIKE $2 ESCAPE '\\' OR cnr_number ILIKE $2 ESCAPE '\\')`);
      }
      if (table === 'cases') {
        if (query.client_id !== undefined) {
          const value = Number(query.client_id);
          if (!Number.isInteger(value) || value < 1 || value > 2147483647) throw Object.assign(new Error('Invalid client id'), { status: 400 });
          params.push(value); filters.push(`client_id=$${params.length}`);
        }
        if (query.case_status !== undefined) {
          if (typeof query.case_status !== 'string' || query.case_status.length > 100) throw Object.assign(new Error('Invalid case status'), { status: 400 });
          params.push(query.case_status); filters.push(`case_status=$${params.length}`);
        }
        if (query.next_hearing_date !== undefined) {
          if (typeof query.next_hearing_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(query.next_hearing_date)) throw Object.assign(new Error('Invalid hearing date'), { status: 400 });
          params.push(query.next_hearing_date); filters.push(`next_hearing_date=$${params.length}`);
        }
      }
      const count = await pool.query(`SELECT count(*)::int AS total FROM ${table} WHERE ${filters.join(' AND ')}`, params);
      params.push(limit, offset);
      const rows = await pool.query(
        `SELECT * FROM ${table} WHERE ${filters.join(' AND ')} ORDER BY id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
      );
      return { rows: rows.rows, total: count.rows[0].total };
    },
    async get(owner, id) {
      const updated = (
        await pool.query(
          `SELECT *
          FROM ${table}
          WHERE lawyer_id = $1 AND id = $2${table === 'cases' ? ' AND deleted_at IS NULL' : ''}`,
          [owner, id]
        )
      ).rows[0];
      if (updated) await audit(owner, 'update', table, updated.id);
      return updated;
    },
    async create(owner, body) {
      const keys = fields.filter((k) => Object.hasOwn(body, k));
      const vals = keys.map((k) => body[k]);
      if (table === 'cases' && body.client_id !== undefined) {
        const client = await pool.query(
          'SELECT id FROM clients WHERE id=$1 AND lawyer_id=$2',
          [body.client_id, owner]
        );
        if (!client.rowCount) throw Object.assign(new Error('Client not found'), { status: 400 });
      }
      const created = (
        await pool.query(
          `INSERT INTO ${table} (lawyer_id${keys.map((k) => ',' + k).join('')})
          VALUES ($1${keys.map((_, i) => ',$' + (i + 2)).join('')})
          RETURNING *`,
          [owner, ...vals]
        )
      ).rows[0];
      if (created) await audit(owner, 'create', table, created.id);
      return created;
    },
    async update(owner, id, body) {
      const keys = fields.filter((k) => Object.hasOwn(body, k));
      if (!keys.length) return null;
      if (table === 'cases' && body.client_id !== undefined) {
        const client = await pool.query(
          'SELECT id FROM clients WHERE id=$1 AND lawyer_id=$2',
          [body.client_id, owner]
        );
        if (!client.rowCount) throw Object.assign(new Error('Client not found'), { status: 400 });
      }
      return (
        await pool.query(
          `UPDATE ${table}
          SET ${keys.map((k, i) => `${k}=$${i + 3}`).join(',')}
          WHERE lawyer_id = $1 AND id = $2${table === 'cases' ? ' AND deleted_at IS NULL' : ''}
          RETURNING *`,
          [owner, id, ...keys.map((k) => body[k])]
        )
      ).rows[0];
    },
    async remove(owner, id) {
      if (table === 'cases') {
        const removed = (await pool.query(
          `UPDATE cases SET deleted_at=now(), updated_at=now()
           WHERE lawyer_id=$1 AND id=$2 AND deleted_at IS NULL RETURNING id`,
          [owner, id]
        )).rows[0];
        if (removed) await audit(owner, 'delete', table, removed.id);
        return removed;
      }
      const removed = (
        await pool.query(
          `DELETE FROM ${table}
          WHERE lawyer_id = $1 AND id = $2
          RETURNING id`,
          [owner, id]
        )
      ).rows[0];
      if (removed) await audit(owner, 'delete', table, removed.id);
      return removed;
    },
  };
}
export function controllers(repo, fields, required, schema) {
  // Reject unknown fields and empty required values before passing the body to the repository.
  const valid = (body, create) =>
    body &&
    typeof body === 'object' &&
    !Array.isArray(body) &&
    Object.keys(body).length &&
    Object.keys(body).every((k) => fields.includes(k)) &&
    (!create || required.every((k) => typeof body[k] === 'string' && body[k].trim())) &&
    required.every(
      (k) => !Object.hasOwn(body, k) || (typeof body[k] === 'string' && body[k].trim())
    );
  return {
    list: async (req, res) => {
      const result = await repo.list(req.lawyerId, req.query.search, req.query);
      res.set('X-Total-Count', String(result.total));
      res.json(result.rows);
    },
    get: async (req, res) => {
      const r = await repo.get(req.lawyerId, req.params.id);
      r ? res.json(r) : res.sendStatus(404);
    },
    create: async (req, res) => {
      const parsed = schema ? schema.safeParse(req.body) : null;
      if ((schema && !parsed.success) || (!schema && !valid(req.body, true))) return res.status(400).json({ message: 'Invalid input' });
      res.status(201).json(await repo.create(req.lawyerId, parsed?.data ?? req.body));
    },
    update: async (req, res) => {
      if (schema) {
        if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) return res.status(400).json({ message: 'Invalid input' });
        const partial = z.object(schema.shape).partial().strict();
        const parsed = partial.safeParse(req.body);
        if (!parsed.success || !Object.keys(parsed.data).length) return res.status(400).json({ message: 'Invalid input' });
        const r = await repo.update(req.lawyerId, req.params.id, parsed.data);
        r ? res.json(r) : res.sendStatus(404);
        return;
      }
      if (!valid(req.body, false)) return res.status(400).json({ message: 'Invalid input' });
      const r = await repo.update(req.lawyerId, req.params.id, req.body);
      r ? res.json(r) : res.sendStatus(404);
    },
    remove: async (req, res) => {
      const r = await repo.remove(req.lawyerId, req.params.id);
      r ? res.sendStatus(204) : res.sendStatus(404);
    },
  };
}
