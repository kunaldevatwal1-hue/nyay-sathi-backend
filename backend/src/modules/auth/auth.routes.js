import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { pool } from '../../config/db.js';
import rateLimit from 'express-rate-limit';
const router = Router();

function refreshCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/auth',
    maxAge: 30 * 24 * 60 * 60 * 1000,
  };
}

function hashRefreshToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function getCookie(req, name) {
  const value = (req.headers.cookie || '').split(';').map(v => v.trim()).find(v => v.startsWith(`${name}=`));
  return value ? decodeURIComponent(value.slice(name.length + 1)) : null;
}

async function createRefreshSession(lawyerId, req) {
  const refreshToken = crypto.randomBytes(48).toString('base64url');
  await pool.query(
    `INSERT INTO refresh_sessions(lawyer_id,token_hash,expires_at,user_agent,ip_address)
     VALUES($1,$2,now() + interval '30 days',$3,$4)`,
    [lawyerId, hashRefreshToken(refreshToken), req.get('user-agent')?.slice(0,500) || null, req.ip?.slice(0,100) || null]
  );
  return refreshToken;
}
// Keep repeated login and registration attempts from overwhelming the auth endpoints.
router.use(rateLimit({ windowMs: 60000, limit: 10 }));
router.post('/register', async (req, res) => {
  const { name, email, password, bar_number } = req.body ?? {};
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    typeof email !== 'string' ||
    !email.includes('@') ||
    typeof password !== 'string' ||
    password.length < 10 ||
    Buffer.byteLength(password) > 72
  )
    return res
      .status(400)
      .json({ message: 'Valid name, email and password (10+ characters, max 72 bytes) required' });
  // Store only the password hash; the plaintext password is never written to the database.
  const hash = await bcrypt.hash(password, 12);
  const r = await pool.query(
    `INSERT INTO lawyers (name, email, password_hash, bar_number)
    VALUES ($1, $2, $3, $4)
    ON CONFLICT (email) DO NOTHING
    RETURNING id, name, email`,
    [name, email.toLowerCase().trim(), hash, bar_number]
  );
  if (!r.rowCount) return res.status(409).json({ message: 'Email already registered' });
  res.status(201).json(r.rows[0]);
});
router.post('/login', async (req, res) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string') return res.sendStatus(400);
  const {
    rows: [user],
  } = await pool.query(
    `SELECT *
    FROM lawyers
    WHERE email = $1`,
    [email.toLowerCase().trim()]
  );
  if (!user || !(await bcrypt.compare(password, user.password_hash)))
    return res.status(401).json({ message: 'Invalid credentials' });
  // The token subject identifies the lawyer and expires after one hour.
  const refreshToken = await createRefreshSession(user.id, req);
  res.cookie('nyay_refresh', refreshToken, refreshCookieOptions());
  res.json({
    token: jwt.sign({}, process.env.JWT_SECRET, {
      subject: String(user.id),
      expiresIn: '1h',
      algorithm: 'HS256',
    }),
  });
});

router.post('/refresh', async (req, res) => {
  const refreshToken = getCookie(req, 'nyay_refresh');
  if (!refreshToken) return res.status(401).json({ message: 'Refresh session required' });
  const tokenHash = hashRefreshToken(refreshToken);
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const { rows } = await db.query(
      `SELECT lawyer_id FROM refresh_sessions
       WHERE token_hash=$1 AND revoked_at IS NULL AND expires_at > now()
       FOR UPDATE`,
      [tokenHash]
    );
    if (!rows.length) {
      await db.query('ROLLBACK');
      return res.status(401).json({ message: 'Refresh session invalid or expired' });
    }
    const lawyerId = rows[0].lawyer_id;
    await db.query('UPDATE refresh_sessions SET revoked_at=now() WHERE token_hash=$1', [tokenHash]);
    const nextToken = crypto.randomBytes(48).toString('base64url');
    await db.query(
      `INSERT INTO refresh_sessions(lawyer_id,token_hash,expires_at,user_agent,ip_address)
       VALUES($1,$2,now() + interval '30 days',$3,$4)`,
      [lawyerId, hashRefreshToken(nextToken), req.get('user-agent')?.slice(0,500) || null, req.ip?.slice(0,100) || null]
    );
    await db.query('COMMIT');
    res.cookie('nyay_refresh', nextToken, refreshCookieOptions());
    res.json({
      token: jwt.sign({}, process.env.JWT_SECRET, {
        subject: String(lawyerId),
        expiresIn: '1h',
        algorithm: 'HS256',
      }),
    });
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  } finally {
    db.release();
  }
});

router.post('/logout', async (req, res) => {
  const refreshToken = getCookie(req, 'nyay_refresh');
  if (refreshToken) {
    await pool.query(
      `UPDATE refresh_sessions SET revoked_at=now()
       WHERE token_hash=$1 AND revoked_at IS NULL`,
      [hashRefreshToken(refreshToken)]
    );
  }
  res.clearCookie('nyay_refresh', {...refreshCookieOptions(), maxAge: undefined});
  res.status(204).send();
});

router.get('/me', async (req, res) => {
  const token = req.headers.authorization?.split(' ');
  if (token?.[0] !== 'Bearer') return res.status(401).json({ message: 'Authentication required' });
  let lawyerId;
  try {
    lawyerId = Number(jwt.verify(token[1], process.env.JWT_SECRET, { algorithms: ['HS256'] }).sub);
  } catch {
    return res.status(401).json({ message: 'Authentication required' });
  }
  const { rows } = await pool.query(
    `SELECT id,name,email,bar_number,phone,office_address,practice_location,
            preferred_language,default_court,letterhead,signature_path,created_at,updated_at
     FROM lawyers WHERE id=$1`,
    [lawyerId]
  );
  if (!rows.length) return res.sendStatus(404);
  res.json(rows[0]);
});

router.patch('/me', async (req, res) => {
  const token = req.headers.authorization?.split(' ');
  if (token?.[0] !== 'Bearer') return res.status(401).json({ message: 'Authentication required' });
  let lawyerId;
  try {
    lawyerId = Number(jwt.verify(token[1], process.env.JWT_SECRET, { algorithms: ['HS256'] }).sub);
  } catch {
    return res.status(401).json({ message: 'Authentication required' });
  }
  const allowed = new Set(['name','bar_number','phone','office_address','practice_location','preferred_language','default_court','letterhead','signature_path']);
  const keys = Object.keys(req.body ?? {}).filter(k => allowed.has(k));
  if (!keys.length) return res.status(400).json({ message: 'No editable profile fields supplied' });
  const set = keys.map((k,i)=>`${k}=$${i+2}`).join(',');
  const { rows } = await pool.query(
    `UPDATE lawyers SET ${set},updated_at=now() WHERE id=$1
     RETURNING id,name,email,bar_number,phone,office_address,practice_location,
               preferred_language,default_court,letterhead,signature_path,created_at,updated_at`,
    [lawyerId,...keys.map(k=>req.body[k])]
  );
  res.json(rows[0]);
});

router.post('/change-password', async (req, res) => {
  const token = req.headers.authorization?.split(' ');
  if (token?.[0] !== 'Bearer') return res.status(401).json({ message: 'Authentication required' });
  let lawyerId;
  try {
    lawyerId = Number(jwt.verify(token[1], process.env.JWT_SECRET, { algorithms: ['HS256'] }).sub);
  } catch {
    return res.status(401).json({ message: 'Authentication required' });
  }
  const { current_password, new_password } = req.body ?? {};
  if (typeof current_password !== 'string' || typeof new_password !== 'string' || new_password.length < 10)
    return res.status(400).json({ message: 'Valid current_password and 10-character new_password required' });
  const { rows } = await pool.query('SELECT password_hash FROM lawyers WHERE id=$1',[lawyerId]);
  if (!rows.length || !(await bcrypt.compare(current_password, rows[0].password_hash)))
    return res.status(401).json({ message: 'Current password is invalid' });
  const hash = await bcrypt.hash(new_password,12);
  await pool.query('UPDATE lawyers SET password_hash=$1,updated_at=now() WHERE id=$2',[hash,lawyerId]);
  await pool.query('UPDATE refresh_sessions SET revoked_at=now() WHERE lawyer_id=$1 AND revoked_at IS NULL',[lawyerId]);
  res.json({ message:'Password changed; refresh sessions revoked' });
});
export default router;
