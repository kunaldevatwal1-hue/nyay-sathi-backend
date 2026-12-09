import express from 'express';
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
app.use(express.json({ limit: '100kb' }));
app.get('/', (req, res) => res.json({ message: 'Nyay Sathi API' }));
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
// Return safe, consistent messages for database errors without exposing unexpected internals.
app.use((err, req, res, next) => {
  const status =
    err.status ??
    (['22P02', '22007', '22008', '23502', '22001'].includes(err.code)
      ? 400
      : ['23503', '23505'].includes(err.code)
        ? 409
        : 500);
  res.status(status).json({
    message:
      status === 500
        ? 'Internal server error'
        : status === 409
          ? 'Database constraint conflict'
          : status === 400
            ? 'Invalid input'
            : err.message,
  });
});
export default app;
