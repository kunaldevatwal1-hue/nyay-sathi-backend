import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { z } from 'zod';
import { pool } from '../../config/db.js';
import rateLimit from 'express-rate-limit';
const router = Router();

function refreshCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/api/auth',
    maxAge: 30 * 24 * 60 * 60 * 1000,
  };
}

function hashRefreshToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function signAccessToken(lawyerId, tokenVersion = 0) {
  return jwt.sign({ tv: tokenVersion }, process.env.JWT_SECRET, {
    subject: String(lawyerId),
    issuer: process.env.JWT_ISSUER || 'nyay-sathi',
    audience: process.env.JWT_AUDIENCE || 'nyay-sathi-api',
    expiresIn: '1h',
    algorithm: 'HS256',
  });
}

const dummyPasswordHash = bcrypt.hashSync('dummy-password-for-enumeration-protection', 12);
const registerSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().refine(value => Buffer.byteLength(value) >= 10 && Buffer.byteLength(value) <= 72, 'Password must be 10-72 bytes'),
  bar_number: z.string().trim().max(50).optional(),
}).strict();

function getCookie(req, name) {
  const value = (req.headers.cookie || '').split(';').map(v => v.trim()).find(v => v.startsWith(`${name}=`));
  return value ? decodeURIComponent(value.slice(name.length + 1)) : null;
}

async function createRefreshSession(lawyerId, req) {
  const refreshToken = crypto.randomBytes(48).toString('base64url');
  const familyId = crypto.randomUUID();
  await pool.query(
    `INSERT INTO refresh_sessions(lawyer_id,token_hash,expires_at,user_agent,ip_address,family_id)
     VALUES($1,$2,now() + interval '30 days',$3,$4,$5)`,
    [lawyerId, hashRefreshToken(refreshToken), req.get('user-agent')?.slice(0,500) || null, req.ip?.slice(0,100) || null, familyId]
  );
  return refreshToken;
}
// Keep repeated login and registration attempts from overwhelming the auth endpoints.
router.use(rateLimit({ windowMs: 60000, limit: 10 }));
router.post('/register', async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Please check the registration details' });
  const { name, email, password, bar_number } = parsed.data;
  const hash = await bcrypt.hash(password, 12);
  await pool.query(
    `INSERT INTO lawyers (name, email, password_hash, bar_number)
    VALUES ($1, $2, $3, $4)
    ON CONFLICT (email) DO NOTHING`,
    [name, email, hash, bar_number]
  );
  res.status(201).json({ message: 'If this email can be registered, the account has been created' });
});
router.post('/login', async (req, res) => {
  const loginSchema = z.object({
    email: z.string().trim().toLowerCase().email().max(254),
    password: z.string().min(1).max(72),
  }).strict();
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Please enter a valid email and password' });
  const { email, password } = parsed.data;
  const {
    rows: [user],
  } = await pool.query(
    `SELECT *
    FROM lawyers
    WHERE email = $1`,
    [email]
  );
  const passwordMatches = await bcrypt.compare(password, user?.password_hash || dummyPasswordHash);
  if (!user || !passwordMatches || (user.locked_until && new Date(user.locked_until) > new Date())) {
    if (user) {
      const count = (user.failed_login_count || 0) + 1;
      await pool.query(
        `UPDATE lawyers SET failed_login_count=$1, locked_until=CASE WHEN $1 >= 5 THEN now() + interval '15 minutes' ELSE locked_until END WHERE id=$2`,
        [count, user.id]
      );
    }
    return res.status(401).json({ message: 'Invalid credentials' });
  }
  await pool.query('UPDATE lawyers SET failed_login_count=0, locked_until=NULL WHERE id=$1', [user.id]);
  // The token subject identifies the lawyer and expires after one hour.
  const refreshToken = await createRefreshSession(user.id, req);
  res.cookie('nyay_refresh', refreshToken, refreshCookieOptions());
  res.json({
    token: signAccessToken(user.id, user.token_version || 0),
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
      `SELECT rs.lawyer_id, rs.family_id, rs.revoked_at, rs.expires_at, l.token_version
       FROM refresh_sessions rs
       JOIN lawyers l ON l.id=rs.lawyer_id
       WHERE rs.token_hash=$1
       FOR UPDATE`,
      [tokenHash]
    );
    if (!rows.length || rows[0].revoked_at || rows[0].expires_at < new Date()) {
      if (rows.length && rows[0].revoked_at && rows[0].family_id) {
        await db.query('UPDATE refresh_sessions SET revoked_at=now() WHERE family_id=$1 AND revoked_at IS NULL', [rows[0].family_id]);
      }
      await db.query('ROLLBACK');
      return res.status(401).json({ message: 'Refresh session invalid or expired' });
    }
    const lawyerId = rows[0].lawyer_id;
    await db.query('UPDATE refresh_sessions SET revoked_at=now() WHERE token_hash=$1', [tokenHash]);
    const nextToken = crypto.randomBytes(48).toString('base64url');
    await db.query(
      `INSERT INTO refresh_sessions(lawyer_id,token_hash,expires_at,user_agent,ip_address,family_id)
       VALUES($1,$2,now() + interval '30 days',$3,$4,$5)`,
      [lawyerId, hashRefreshToken(nextToken), req.get('user-agent')?.slice(0,500) || null, req.ip?.slice(0,100) || null, rows[0].family_id]
    );
    await db.query('COMMIT');
    res.cookie('nyay_refresh', nextToken, refreshCookieOptions());
    res.json({
      token: signAccessToken(lawyerId, rows[0].token_version || 0),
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
    lawyerId = Number(jwt.verify(token[1], process.env.JWT_SECRET, {
      algorithms: ['HS256'],
      issuer: process.env.JWT_ISSUER || 'nyay-sathi',
      audience: process.env.JWT_AUDIENCE || 'nyay-sathi-api',
    }).sub);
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
    lawyerId = Number(jwt.verify(token[1], process.env.JWT_SECRET, {
      algorithms: ['HS256'],
      issuer: process.env.JWT_ISSUER || 'nyay-sathi',
      audience: process.env.JWT_AUDIENCE || 'nyay-sathi-api',
    }).sub);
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
    lawyerId = Number(jwt.verify(token[1], process.env.JWT_SECRET, {
      algorithms: ['HS256'],
      issuer: process.env.JWT_ISSUER || 'nyay-sathi',
      audience: process.env.JWT_AUDIENCE || 'nyay-sathi-api',
    }).sub);
  } catch {
    return res.status(401).json({ message: 'Authentication required' });
  }
  const { current_password, new_password } = req.body ?? {};
  if (typeof current_password !== 'string' || typeof new_password !== 'string'
    || Buffer.byteLength(new_password) < 10 || Buffer.byteLength(new_password) > 72)
    return res.status(400).json({ message: 'Valid current_password and 10-character new_password required' });
  const { rows } = await pool.query('SELECT password_hash FROM lawyers WHERE id=$1',[lawyerId]);
  if (!rows.length || !(await bcrypt.compare(current_password, rows[0].password_hash)))
    return res.status(401).json({ message: 'Current password is invalid' });
  const hash = await bcrypt.hash(new_password,12);
  await pool.query(
    'UPDATE lawyers SET password_hash=$1,token_version=token_version+1,updated_at=now() WHERE id=$2',
    [hash, lawyerId]
  );
  await pool.query('UPDATE refresh_sessions SET revoked_at=now() WHERE lawyer_id=$1 AND revoked_at IS NULL',[lawyerId]);
  res.json({ message:'Password changed; refresh sessions revoked' });
});
export default router;
