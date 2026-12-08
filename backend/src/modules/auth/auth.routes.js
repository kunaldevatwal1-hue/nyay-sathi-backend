import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from '../../config/db.js';
import rateLimit from 'express-rate-limit';
const router = Router();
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
  res.json({
    token: jwt.sign({}, process.env.JWT_SECRET, {
      subject: String(user.id),
      expiresIn: '1h',
      algorithm: 'HS256',
    }),
  });
});
export default router;
