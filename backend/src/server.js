import 'dotenv/config';
import { z } from 'zod';
import app from './app.js';
import { pool } from './config/db.js';

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32).refine(value => !value.startsWith('replace_'), 'JWT_SECRET is still using a placeholder'),
  JWT_ISSUER: z.string().optional().default('nyay-sathi'),
  JWT_AUDIENCE: z.string().optional().default('nyay-sathi-api'),
  PORT: z.coerce.number().int().min(1).max(65535).optional().default(3000),
  HOST: z.string().optional().default('127.0.0.1'),
  NODE_ENV: z.enum(['development', 'test', 'production']).optional().default('development'),
});
const env = envSchema.safeParse(process.env);
if (!env.success) {
  console.error(JSON.stringify({ level: 'fatal', message: 'Invalid environment', issues: env.error.issues }));
  process.exit(1);
}
Object.assign(process.env, env.data);

await pool.query('SELECT 1');
const server = app.listen(env.data.PORT, env.data.HOST, () =>
  console.log(JSON.stringify({ level: 'info', message: 'Nyay Sathi listening', host: env.data.HOST, port: env.data.PORT }))
);

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(JSON.stringify({ level: 'info', message: 'Shutdown started', signal }));
  server.close(async error => {
    if (error) console.error(JSON.stringify({ level: 'error', message: 'HTTP server failed to close', error: error.message }));
    await pool.end();
    process.exit(error ? 1 : 0);
  });
}
process.once('SIGTERM', () => shutdown('SIGTERM'));
process.once('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', reason => {
  console.error(JSON.stringify({ level: 'fatal', message: 'Unhandled rejection', error: reason instanceof Error ? reason.message : String(reason) }));
  process.exit(1);
});
process.on('uncaughtException', error => {
  console.error(JSON.stringify({ level: 'fatal', message: 'Uncaught exception', error: error.message }));
  process.exit(1);
});
