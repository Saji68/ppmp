/**
 * پاک کردن کامل داده‌ها و اجرای دوبارهٔ migrationها.
 *   npm run db:reset -- --yes
 * ⚠️ همهٔ جدول‌ها حذف می‌شوند. هرگز روی دیتابیس واقعی اجرا نکنید.
 */
import 'dotenv/config';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { getNodeDatabase } from '../src/db';

const { db, pool } = getNodeDatabase();

async function main() {
  if (!process.argv.includes('--yes')) {
    console.error('⚠️  این دستور همهٔ داده‌ها را پاک می‌کند.');
    console.error('   برای اجرا: npm run db:reset -- --yes');
    process.exit(1);
  }
  if (process.env.NODE_ENV === 'production' && !process.argv.includes('--force-production')) {
    console.error('⛔ اجرای این دستور در محیط production مسدود است.');
    process.exit(1);
  }

  console.log('▶ حذف schema …');
  await db.execute(sql`DROP SCHEMA public CASCADE; CREATE SCHEMA public;`);
  console.log('▶ اجرای دوبارهٔ migrationها …');
  await migrate(db, { migrationsFolder: './drizzle' });
  console.log('✅ دیتابیس از نو ساخته شد. برای دادهٔ نمونه: npm run db:seed');
  await pool.end();
}

main().catch(async (err) => {
  console.error('❌ خطا:', err);
  await pool.end().catch(() => {});
  process.exit(1);
});
