import 'dotenv/config';
import pg from 'pg';

const pool = new pg.Pool({
  connectionString: process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: true } : undefined,
  connectionTimeoutMillis: 15000,
});
try {
  if (!process.env.MIGRATION_DATABASE_URL && !process.env.DATABASE_URL) throw new Error('Missing database URL');
  const { rows } = await pool.query(`
    select c.relname as name, c.relrowsecurity as rls
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
      and c.relname in ('admin_users','admin_sessions','audit_logs','calibration_decisions',
      'cycle_participants','employee_cycle_tags','employees','evaluation_answers',
      'evaluation_assignments','evaluation_cycles','evaluation_links','evaluation_tags',
      'evaluations','import_batches','org_units','question_options','questions',
      'rate_limit_hits','relationships','settings','tags')
  `);
  if (rows.length !== 21 || rows.some(r => !r.rls)) throw new Error('Incomplete schema or RLS');
  console.log('اتصال دیتابیس برقرار است؛ ۲۱ جدول برنامه وجود دارد و RLS همهٔ آن‌ها فعال است.');
} catch {
  console.error('بررسی دیتابیس ناموفق بود؛ اتصال، migrationها و RLS را بررسی کنید.');
  process.exitCode = 1;
} finally {
  await pool.end();
}
