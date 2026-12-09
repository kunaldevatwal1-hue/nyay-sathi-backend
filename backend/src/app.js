import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import pino from 'pino';
import pinoHttp from 'pino-http';
import crypto from 'node:crypto';
import { auth } from './middlewares/auth.js';
import { pool } from './config/db.js';
import authRoutes from './modules/auth/auth.routes.js';
import clients from './modules/clients/client.routes.js';
import cases from './modules/cases/case.routes.js';
import hearings from './modules/hearings/hearing.routes.js';
import orders from './modules/orders/order.routes.js';
import diary from './modules/diary/diary.routes.js';
import templates from './modules/templates/template.routes.js';
import documents from './modules/documents/document.routes.js';
import aiRoutes from './modules/documents/ai.routes.js';
import fees from './modules/fees/fee.routes.js';
import caseNotes from './modules/cases/case.notes.routes.js';
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', Number(process.env.TRUST_PROXY ?? 1));
const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  redact: ['req.headers.authorization', 'req.body.password', 'req.body.password_hash', 'req.body.current_password', 'req.body.new_password'],
});
app.use(pinoHttp({
  logger,
  genReqId: req => req.headers['x-request-id']?.toString().slice(0, 100) || crypto.randomUUID(),
}));
const corsOrigins = (process.env.CORS_ORIGIN || '').split(',').map(origin => origin.trim()).filter(Boolean);
app.use(cors({
  origin(origin, callback) {
    callback(null, !origin || corsOrigins.includes(origin));
  },
  credentials: true,
}));
app.use(helmet());
app.use(express.json({ limit: '100kb' }));
app.get('/', (req, res) => res.json({ message: 'Nyay Sathi API' }));
app.get('/healthz', (_req, res) => res.status(200).json({ status: 'ok' }));
app.get('/readyz', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.status(200).json({ status: 'ready' });
  } catch {
    res.status(503).json({ status: 'unavailable' });
  }
});
app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ database:'ok', ollama:process.env.OLLAMA_URL ? 'configured' : 'not_configured', pdf:'ready', ocr:process.env.OCR_LANGS ? 'configured' : 'optional' });
  } catch {
    res.status(503).json({ database:'unavailable' });
  }
});
// Login and registration are public; the practice-data routes below require a token.
app.use('/api/auth', authRoutes);
for (const [path, router] of Object.entries({ clients, cases, hearings, orders, diary, templates }))
  app.use('/api/' + path, auth, router);
app.use('/api', auth, documents);
app.use('/api/drafts', auth, aiRoutes);
app.use('/api/fees', auth, fees);
app.use('/api/cases', auth, caseNotes);
app.use((req, res) => res.status(404).json({ message: 'Not found' }));
app.use((err, req, res, _next) => {
  let status = Number.isInteger(err.status) ? err.status : 500;
  if (err.type === 'entity.parse.failed') status = 400;
  if (err.type === 'entity.too.large') status = 413;
  if (err.code === '22003') status = 400;
  if (['22P02', '22007', '22008', '23502', '22001'].includes(err.code)) status = 400;
  if (['23503', '23505'].includes(err.code) && status === 500) status = 409;
  if (status >= 500) req.log?.error({ err, requestId: req.id }, 'Request failed');
  const message = status === 400 ? 'Invalid input'
    : status === 413 ? 'Request payload too large'
      : status === 409 ? 'Database constraint conflict'
        : status === 502 ? 'Court service is not responding'
          : status === 503 ? 'Court data service is not available'
            : status >= 500 ? 'Internal server error'
              : err.message || 'Request failed';
  res.status(status).json({ message });
});
export default app;
