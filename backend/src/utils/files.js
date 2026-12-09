import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';

export function safeStoredName(originalName) {
  const ext = path.extname(originalName).toLowerCase().replace(/[^a-z0-9.]/g, '');
  return `${Date.now()}-${randomBytes(12).toString('hex')}${ext}`;
}

export async function ensureDirectory(directory) {
  await mkdir(directory, { recursive: true });
  return directory;
}
