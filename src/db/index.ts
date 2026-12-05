import { drizzle } from 'drizzle-orm/node-postgres';
import { databaseRequestStorage } from './requestScope';
import { Pool } from 'pg';
import * as schema from './schema';

/** اسکریپت‌های Node یک نمونه می‌سازند و در پایان pool.end() را اجرا می‌کنند. */
export function createDatabase() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('متغیر محیطی DATABASE_URL تنظیم نشده است.');
  }
  const pool = new Pool({
    connectionString,
    max: Math.max(1, Number(process.env.DATABASE_POOL_MAX || 2)),
    // این pool فقط متعلق به همان درخواست است؛ اتصال‌ها داخل آن قابل‌استفاده‌اند.
    idleTimeoutMillis: 5_000,
    connectionTimeoutMillis: 15_000,
    ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: true } : undefined,
  });
  pool.on('error', () => console.error('[database] اتصال بیکار بسته شد.'));
  return { db: drizzle(pool, { schema }), pool };
}

// سرور Node دائمی و اسکریپت‌ها می‌توانند اتصال را میان فراخوانی‌ها شریک شوند.
// این شاخه هرگز در Worker استفاده نمی‌شود. در زمان import اتصالی ساخته نمی‌شود.
let nodeDatabase: ReturnType<typeof createDatabase> | undefined;
export function getNodeDatabase() {
  return nodeDatabase ??= createDatabase();
}
export function getDb() {
  const scope = databaseRequestStorage.getStore();
  if (!scope) {
    if (process.env.DEPLOYMENT_TARGET === 'cloudflare') throw new Error('Cloudflare request context is missing.');
    return getNodeDatabase().db;
  }
  if (!scope.database) {
    const { db, pool } = createDatabase();
    scope.database = db;
    scope.close.add(() => pool.end());
  }
  return scope.database as ReturnType<typeof createDatabase>['db'];
}
export { schema };
export type Db = ReturnType<typeof getDb>;
