import { and, eq, gt, lt } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getDb } from '@/db';
import { adminSessions, adminUsers } from '@/db/schema';
import { hashPassword, randomToken, sha256, verifyPassword } from './crypto';
import { env } from './env';

export const SESSION_COOKIE = 'ce_session';

const MAX_FAILED = 8;
const LOCK_MINUTES = 15;

export interface SessionUser {
  id: string;
  username: string;
  name: string;
  role: 'ADMIN' | 'VIEWER';
}

/* --------------------------------------------------------------- ورود ---- */

export type LoginResult =
  | { ok: true; user: SessionUser }
  | { ok: false; error: string };

export async function login(
  username: string,
  password: string,
  meta: { ip?: string | null; userAgent?: string | null } = {},
): Promise<LoginResult> {
  const uname = String(username || '').trim().toLowerCase();
  const [user] = await getDb().select().from(adminUsers).where(eq(adminUsers.username, uname));

  // تأخیر یکسان برای کاربر ناموجود تا نشت اطلاعات نداشته باشیم
  if (!user) {
    await verifyPassword(password, 'scrypt$00$00');
    return { ok: false, error: 'نام کاربری یا رمز عبور درست نیست.' };
  }
  if (!user.active) return { ok: false, error: 'این حساب غیرفعال شده است.' };
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    return { ok: false, error: `به دلیل تلاش‌های ناموفق، ورود تا ${LOCK_MINUTES} دقیقه قفل است.` };
  }

  const okPass = await verifyPassword(password, user.passwordHash);
  if (!okPass) {
    const failed = user.failedAttempts + 1;
    await getDb()
      .update(adminUsers)
      .set({
        failedAttempts: failed,
        lockedUntil: failed >= MAX_FAILED ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null,
        updatedAt: new Date(),
      })
      .where(eq(adminUsers.id, user.id));
    return { ok: false, error: 'نام کاربری یا رمز عبور درست نیست.' };
  }

  await getDb()
    .update(adminUsers)
    .set({ failedAttempts: 0, lockedUntil: null, lastLoginAt: new Date(), updatedAt: new Date() })
    .where(eq(adminUsers.id, user.id));

  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + env.sessionTtlHours * 3600_000);
  await getDb().insert(adminSessions).values({
    tokenHash: sha256(token),
    userId: user.id,
    expiresAt,
    ip: meta.ip ?? null,
    userAgent: meta.userAgent?.slice(0, 250) ?? null,
  });

  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    // فقط وقتی سامانه روی HTTPS است Secure می‌شود؛ وگرنه روی http://آدرس-سرور ورود ممکن نبود
    secure: env.cookieSecure,
    path: '/',
    expires: expiresAt,
  });

  // پاک‌سازی نشست‌های منقضی
  await getDb().delete(adminSessions).where(lt(adminSessions.expiresAt, new Date()));

  return {
    ok: true,
    user: { id: user.id, username: user.username, name: user.name, role: user.role },
  };
}

export async function logout() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await getDb().delete(adminSessions).where(eq(adminSessions.tokenHash, sha256(token)));
  }
  jar.delete(SESSION_COOKIE);
}

/* ------------------------------------------------------- خواندن نشست ----- */

export async function getSessionUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const rows = await getDb()
    .select({
      id: adminUsers.id,
      username: adminUsers.username,
      name: adminUsers.name,
      role: adminUsers.role,
      active: adminUsers.active,
      sessionId: adminSessions.id,
    })
    .from(adminSessions)
    .innerJoin(adminUsers, eq(adminUsers.id, adminSessions.userId))
    .where(and(eq(adminSessions.tokenHash, sha256(token)), gt(adminSessions.expiresAt, new Date())))
    .limit(1);

  const row = rows[0];
  if (!row || !row.active) return null;

  // در Worker پیش از پایان پاسخ منتظر ثبت فعالیت می‌مانیم.
  await getDb().update(adminSessions)
    .set({ lastSeenAt: new Date() })
    .where(eq(adminSessions.id, row.sessionId))
    .catch(() => {});

  return { id: row.id, username: row.username, name: row.name, role: row.role };
}

/** در Server Componentهای پنل ادمین استفاده می‌شود */
export async function requireAdmin(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect('/admin/login');
  return user;
}

/** فقط نقش ADMIN اجازهٔ تغییر داده دارد؛ VIEWER فقط می‌بیند */
export async function requireWriter(): Promise<SessionUser> {
  const user = await requireAdmin();
  if (user.role !== 'ADMIN') redirect('/admin?forbidden=1');
  return user;
}

export { hashPassword };
