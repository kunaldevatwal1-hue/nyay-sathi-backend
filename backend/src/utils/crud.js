import { pool } from '../config/db.js';
// Table and column names come from module-defined allowlists; user values stay parameterized.
export function repository(table, fields) {
  return {
    async list(owner, search) {
      return (
        await pool.query(
          `SELECT *
          FROM ${table}
          WHERE lawyer_id = $1
          ${search && table === 'clients' ? 'AND (name ILIKE $2 OR village ILIKE $2)' : ''}
          ORDER BY id DESC`,
          search && table === 'clients' ? [owner, `%${search}%`] : [owner]
        )
      ).rows;
    },
    async get(owner, id) {
      return (
        await pool.query(
          `SELECT *
          FROM ${table}
          WHERE lawyer_id = $1 AND id = $2`,
          [owner, id]
        )
      ).rows[0];
    },
    async create(owner, body) {
      const keys = fields.filter((k) => Object.hasOwn(body, k));
      const vals = keys.map((k) => body[k]);
      return (
        await pool.query(
          `INSERT INTO ${table} (lawyer_id${keys.map((k) => ',' + k).join('')})
          VALUES ($1${keys.map((_, i) => ',$' + (i + 2)).join('')})
          RETURNING *`,
          [owner, ...vals]
        )
      ).rows[0];
    },
    async update(owner, id, body) {
      const keys = fields.filter((k) => Object.hasOwn(body, k));
      if (!keys.length) return null;
      return (
        await pool.query(
          `UPDATE ${table}
          SET ${keys.map((k, i) => `${k}=$${i + 3}`).join(',')}
          WHERE lawyer_id = $1 AND id = $2
          RETURNING *`,
          [owner, id, ...keys.map((k) => body[k])]
        )
      ).rows[0];
    },
    async remove(owner, id) {
      return (
        await pool.query(
          `DELETE FROM ${table}
          WHERE lawyer_id = $1 AND id = $2
          RETURNING id`,
          [owner, id]
        )
      ).rows[0];
    },
  };
}
export function controllers(repo, fields, required) {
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
    list: async (req, res) => res.json(await repo.list(req.lawyerId, req.query.search)),
    get: async (req, res) => {
      const r = await repo.get(req.lawyerId, req.params.id);
      r ? res.json(r) : res.sendStatus(404);
    },
    create: async (req, res) => {
      if (!valid(req.body, true)) return res.sendStatus(400);
      res.status(201).json(await repo.create(req.lawyerId, req.body));
    },
    update: async (req, res) => {
      if (!valid(req.body, false)) return res.sendStatus(400);
      const r = await repo.update(req.lawyerId, req.params.id, req.body);
      r ? res.json(r) : res.sendStatus(404);
    },
    remove: async (req, res) => {
      const r = await repo.remove(req.lawyerId, req.params.id);
      r ? res.sendStatus(204) : res.sendStatus(404);
    },
  };
}
