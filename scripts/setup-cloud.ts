import 'dotenv/config';
import { eq } from 'drizzle-orm';
import { getNodeDatabase } from '../src/db';
import { adminUsers, settings } from '../src/db/schema';
import { hashPassword } from '../src/lib/crypto';
import { normalizeAppUrl } from '../src/lib/appUrl';

const { db, pool } = getNodeDatabase();

async function main() {
try {
  const baseUrl = normalizeAppUrl(process.env.APP_BASE_URL || '', true);
  if (!baseUrl) throw new Error('APP_BASE_URL را برابر آدرس واقعی HTTPS سامانه، بدون /admin قرار دهید.');
  const username = (process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase();
  const [existing] = await db.select({ id: adminUsers.id }).from(adminUsers).where(eq(adminUsers.username, username));
  if (!existing) {
    const password = process.env.ADMIN_PASSWORD || '';
    if (password.length < 12) throw new Error('ADMIN_PASSWORD باید حداقل ۱۲ کاراکتر باشد.');
    await db.insert(adminUsers).values({
      username,
      name: process.env.ADMIN_NAME || 'مدیر سامانه',
      passwordHash: await hashPassword(password),
      role: 'ADMIN',
    });
    console.log('حساب مدیر ساخته شد.');
  } else {
    console.log('حساب مدیر از قبل وجود دارد؛ رمز آن تغییر نکرد.');
  }
  await db.insert(settings).values({ key: 'baseUrl', value: baseUrl })
    .onConflictDoUpdate({ target: settings.key, set: { value: baseUrl, updatedAt: new Date() } });
  console.log('آدرس عمومی لینک‌ها ثبت شد. دادهٔ نمونه‌ای وارد نشد.');
} catch {
  console.error('راه‌اندازی کامل نشد. آدرس APP_BASE_URL، رمز مدیر، اتصال دیتابیس و اجرای migration را بررسی کنید.');
  process.exitCode = 1;
} finally {
  await pool.end();
}

}
main();
