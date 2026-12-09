import jwt from 'jsonwebtoken';
import { pool } from '../config/db.js';
export async function auth(req, res, next) {
  try {
    const token = req.headers.authorization?.split(' ');
    if (token?.[0] !== 'Bearer') throw Error();
    // The token subject is the lawyer ID used to scope all practice-data queries.
    const payload = jwt.verify(token[1], process.env.JWT_SECRET, {
      algorithms: ['HS256'],
      issuer: process.env.JWT_ISSUER || 'nyay-sathi',
      audience: process.env.JWT_AUDIENCE || 'nyay-sathi-api',
    });
    req.lawyerId = Number(payload.sub);
    if (!Number.isSafeInteger(req.lawyerId)) throw Error();
    const { rows } = await pool.query('SELECT token_version FROM lawyers WHERE id=$1', [req.lawyerId]);
    if (!rows.length || Number(payload.tv ?? 0) !== Number(rows[0].token_version)) throw Error();
    next();
  } catch {
    res.status(401).json({ message: 'Authentication required' });
  }
}
