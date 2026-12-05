/**
 * اجرای Migrationها روی دیتابیس.
 *   npm run db:migrate
 *
 * عمداً جاوااسکریپت خالص است (نه TypeScript) تا در محیط production و داخل
 * کانتینر، بدون نیاز به ابزار توسعه اجرا شود.
 */
import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

const connectionString = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
if (!connectionString) {
  console.error('❌ متغیر محیطی DATABASE_URL تنظیم نشده است.');
  process.exit(1);
}

const pool = new pg.Pool({
  connectionString,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: true } : undefined,
});

try {
  console.log('▶ اجرای migrationها …');
  await migrate(drizzle(pool), { migrationsFolder: './drizzle' });
  console.log('✅ دیتابیس به‌روز است.');
} catch (err) {
  console.error('❌ خطا در اجرای migration:', err);
  process.exitCode = 1;
} finally {
  await pool.end().catch(() => {});
}
