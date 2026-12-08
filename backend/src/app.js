import express from 'express';
import { auth } from './middlewares/auth.js';
import authRoutes from './modules/auth/auth.routes.js';
import clients from './modules/clients/client.routes.js';
import cases from './modules/cases/case.routes.js';
import hearings from './modules/hearings/hearing.routes.js';
import orders from './modules/orders/order.routes.js';
import diary from './modules/diary/diary.routes.js';
const app = express();
app.use(express.json({ limit: '100kb' }));
app.get('/', (req, res) => res.json({ message: 'Nyay Sathi API' }));
// Login and registration are public; the practice-data routes below require a token.
app.use('/api/auth', authRoutes);
for (const [path, router] of Object.entries({ clients, cases, hearings, orders, diary }))
  app.use('/api/' + path, auth, router);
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
