import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

// این اسکریپت فقط در runner اجرا می‌شود؛ رمزها را چاپ یا در مخزن ذخیره نمی‌کند.
const names = ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'DATABASE_URL', 'SESSION_SECRET', 'APP_BASE_URL'];
const missing = names.filter(name => !process.env[name]);
if (missing.length) throw new Error(`Set GitHub repository secrets/variables: ${missing.join(', ')}`);
if (process.env.SESSION_SECRET.length < 32) throw new Error('SESSION_SECRET must contain at least 32 characters.');
const u = new URL(process.env.APP_BASE_URL);
if (u.protocol !== 'https:' || u.username || u.password || u.pathname !== '/' || u.search || u.hash ||
    /^(localhost|0\.0\.0\.0|127\.|\[::1\])/.test(u.hostname) || u.hostname.endsWith('.localhost')) {
  throw new Error('APP_BASE_URL must be the public HTTPS origin, without /admin.');
}
if (!process.env.RUNNER_TEMP) throw new Error('Run this script inside GitHub Actions.');
writeFileSync(join(process.env.RUNNER_TEMP, 'ppmp-runtime-secrets.json'), JSON.stringify({
  DATABASE_URL: process.env.DATABASE_URL,
  SESSION_SECRET: process.env.SESSION_SECRET,
  APP_BASE_URL: u.origin,
}), { mode: 0o600 });
console.log('Deployment configuration is valid.');
