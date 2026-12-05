/**
 * ساخت یا بازنشانی کاربر ادمین.
 *   npm run create:admin -- --username=admin --password='...' --name='مدیر سامانه'
 * اگر آرگومان داده نشود، مقادیر از متغیرهای محیطی ADMIN_* خوانده می‌شوند.
 */
import 'dotenv/config';
import { eq } from 'drizzle-orm';
import { getNodeDatabase } from '../src/db';

const { db, pool } = getNodeDatabase();
import { adminUsers } from '../src/db/schema';
import { hashPassword } from '../src/lib/crypto';

function arg(name: string): string | undefined {
  const hit = process.argv.slice(2).find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : undefined;
}

async function main() {
  const username = (arg('username') || process.env.ADMIN_USERNAME || 'admin').toLowerCase().trim();
  const password = arg('password') || process.env.ADMIN_PASSWORD;
  const name = arg('name') || process.env.ADMIN_NAME || 'مدیر سامانه';
  const role = (arg('role') || 'ADMIN').toUpperCase() === 'VIEWER' ? 'VIEWER' : 'ADMIN';

  if (!password || password.length < 8) {
    console.error('❌ رمز عبور لازم است و باید حداقل ۸ کاراکتر باشد.');
    console.error('   نمونه: npm run create:admin -- --username=admin --password=\'YourPass123!\'');
    process.exit(1);
  }

  const passwordHash = await hashPassword(password);
  const [existing] = await db.select().from(adminUsers).where(eq(adminUsers.username, username));

  if (existing) {
    await db
      .update(adminUsers)
      .set({ passwordHash, name, role, active: true, failedAttempts: 0, lockedUntil: null, updatedAt: new Date() })
      .where(eq(adminUsers.id, existing.id));
    console.log(`✅ رمز عبور کاربر «${username}» بازنشانی شد.`);
  } else {
    await db.insert(adminUsers).values({ username, name, passwordHash, role });
    console.log(`✅ کاربر «${username}» با نقش ${role} ساخته شد.`);
  }

  await pool.end();
}

main().catch(async (err) => {
  console.error('❌ خطا:', err);
  await pool.end().catch(() => {});
  process.exit(1);
});
