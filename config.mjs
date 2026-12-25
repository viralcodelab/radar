import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export const root = path.dirname(fileURLToPath(import.meta.url));
export function loadEnv() {
  const file = path.join(root, '.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}
loadEnv();
const num = (key, fallback, min, max) => {
  const n = Number(process.env[key] || fallback);
  if (!Number.isFinite(n) || n < min || n > max) throw new Error('Invalid setting: ' + key);
  return n;
};
export const config = {
  token: process.env.TELEGRAM_BOT_TOKEN || '',
  groqKey: process.env.GROQ_API_KEY || '',
  owner: process.env.OWNER_CHAT_ID || '',
  model: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
  maxAge: num('MAX_AGE_MINUTES', 60, 1, 10080),
  interval: num('POLL_SECONDS', 120, 30, 86400),
  concurrency: num('FETCH_CONCURRENCY', 5, 1, 12),
  minScore: num('MIN_SCORE', 75, 0, 100),
  groqDelay: num('GROQ_DELAY_MS', 1000, 0, 60000),
  railway: !!process.env.RAILWAY_PROJECT_ID,
  miniappUrl: process.env.MINIAPP_URL || (process.env.RAILWAY_PUBLIC_DOMAIN ? 'https://'+process.env.RAILWAY_PUBLIC_DOMAIN : ''),
  port: num('PORT', 3000, 1024, 65535),
};
export function channels() {
  const p = path.join(root, 'telegram_channels.json');
  const data = JSON.parse(fs.readFileSync(p, 'utf8'));
  const list = Array.isArray(data) ? data : data.channels;
  return [...new Set(list.map(x => String(x.username || '').toLowerCase()).filter(x => /^[a-z][a-z0-9_]{4,31}$/.test(x)))];
}
export function filters() { return fs.readFileSync(path.join(root, 'filters.txt'), 'utf8').trim(); }
