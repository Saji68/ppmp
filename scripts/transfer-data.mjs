import 'dotenv/config';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import pg from 'pg';

// ترتیب جدول‌ها وابستگی کلیدهای خارجی را رعایت می‌کند؛ نشست‌ها منتقل نمی‌شوند.
const tables = ['admin_users', 'org_units', 'employees', 'relationships', 'evaluation_cycles',
  'cycle_participants', 'questions', 'question_options', 'evaluation_assignments', 'evaluations',
  'evaluation_answers', 'tags', 'evaluation_tags', 'employee_cycle_tags', 'calibration_decisions',
  'evaluation_links', 'import_batches', 'audit_logs', 'settings'];
const [operation, file] = process.argv.slice(2);
if (!['export', 'import'].includes(operation) || !file || !process.env.DATABASE_URL) {
  console.error('Set DATABASE_URL in .env. Usage: npm run db:export -- backups/ppmp-data.json (or db:import).');
  process.exit(1);
}
const client = new pg.Client({ connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: true } : undefined,
  connectionTimeoutMillis: 15000 });
try {
  await client.connect();
  if (operation === 'export') {
    if (existsSync(file)) throw new Error('Output file already exists. Choose a new filename.');
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const data = {};
    for (const table of tables) {
      const { rows } = await client.query(`select row_to_json(t) as row from public."${table}" t`);
      data[table] = rows.map(r => r.row);
    }
    await client.query('COMMIT');
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify({ format: 'ppmp-data-v1', createdAt: new Date().toISOString(), data }),
      { mode: 0o600, flag: 'wx' });
    console.log('Data exported. Keep this private file offline; do not commit it to GitHub.');
    for (const table of tables) console.log(`${table}: ${data[table].length}`);
  } else {
    const payload = JSON.parse(readFileSync(file, 'utf8'));
    if (payload.format !== 'ppmp-data-v1' || !payload.data ||
        Object.keys(payload.data).length !== tables.length || tables.some(t => !Array.isArray(payload.data[t]))) {
      throw new Error('Invalid PPMP backup format.');
    }
    await client.query('BEGIN');
    // هیچ جدول پرشده‌ای بازنویسی یا پاک نمی‌شود؛ مقصد باید فقط migration شده باشد.
    for (const table of tables) {
      const { rows } = await client.query(`select count(*)::int as n from public."${table}"`);
      if (rows[0].n !== 0) throw new Error(`Destination table ${table} is not empty. Import stopped without changes.`);
    }
    for (const table of tables) {
      const meta = await client.query(`select column_name, data_type from information_schema.columns
        where table_schema = 'public' and table_name = $1`, [table]);
      const types = new Map(meta.rows.map(r => [r.column_name, r.data_type]));
      for (const row of payload.data[table]) {
        const keys = Object.keys(row);
        if (!keys.length || keys.some(k => !types.has(k))) throw new Error(`Invalid columns for ${table}`);
        const values = keys.map(k => (types.get(k) === 'jsonb' && row[k] !== null) ? JSON.stringify(row[k]) : row[k]);
        const columns = keys.map(k => '"' + k + '"').join(',');
        await client.query(`insert into public."${table}" (${columns}) values (${keys.map((_, i) => '$' + (i + 1)).join(',')})`, values);
      }
      const { rows } = await client.query(`select count(*)::int as n from public."${table}"`);
      if (rows[0].n !== payload.data[table].length) throw new Error(`Row count mismatch for ${table}`);
      console.log(`${table}: ${rows[0].n}`);
    }
    await client.query('COMMIT');
    console.log('Import committed. IDs, evaluation tokens and password hashes preserved. Sessions were not transferred.');
  }
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  // فقط خطاهای عملیاتی خود اسکریپت چاپ می‌شوند؛ خطای driver ممکن است دادهٔ حساس داشته باشد.
  console.error(error?.code ? 'Database operation failed; check the connection and schema. No import was committed.' : error.message);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
