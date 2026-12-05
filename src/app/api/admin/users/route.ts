import { asc } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { adminUsers } from '@/db/schema';
import { audit } from '@/lib/audit';
import { ApiError, clientIp, handler, ok, parseBody, requireApiWriter } from '@/lib/api';
import { hashPassword } from '@/lib/crypto';

/** خطای یکتایی دیتابیس (کد ۲۳۵۰۵ پستگرس) را تشخیص می‌دهد */
function isUniqueViolation(e: unknown, constraint?: string): boolean {
  const err = e as { code?: string; constraint?: string } | null | undefined;
  if (!err || err.code !== '23505') return false;
  return constraint ? err.constraint === constraint : true;
}

const PUBLIC_COLUMNS = {
  id: adminUsers.id,
  username: adminUsers.username,
  name: adminUsers.name,
  email: adminUsers.email,
  role: adminUsers.role,
  active: adminUsers.active,
  mustChangePass: adminUsers.mustChangePass,
  lastLoginAt: adminUsers.lastLoginAt,
  createdAt: adminUsers.createdAt,
};

/** هرگز passwordHash در پاسخ برگردانده نمی‌شود */
export const GET = handler(async (req) => {
  await requireApiWriter(req);
  const rows = await getDb().select(PUBLIC_COLUMNS).from(adminUsers).orderBy(asc(adminUsers.username));
  return ok({ users: rows });
});

const createSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'نام کاربری حداقل ۳ نویسه باشد.')
    .max(50)
    .regex(/^[a-zA-Z0-9_.-]+$/, 'نام کاربری فقط می‌تواند حروف لاتین، رقم و . _ - باشد.'),
  name: z.string().trim().min(1, 'نام لازم است.').max(200),
  email: z.string().trim().max(200).email('ایمیل معتبر نیست.').optional().nullable(),
  password: z.string().min(8, 'رمز عبور حداقل ۸ نویسه باشد.').max(200),
  role: z.enum(['ADMIN', 'VIEWER']).default('ADMIN'),
});

export const POST = handler(async (req) => {
  const actor = await requireApiWriter(req);
  const body = await parseBody(req, createSchema);
  const passwordHash = await hashPassword(body.password);

  let created;
  try {
    [created] = await getDb()
      .insert(adminUsers)
      .values({
        username: body.username.toLowerCase(),
        name: body.name,
        email: body.email?.trim() || null,
        passwordHash,
        role: body.role,
        // کاربر تازه در نخستین ورود باید رمز را عوض کند
        mustChangePass: true,
      })
      .returning(PUBLIC_COLUMNS);
  } catch (e) {
    if (isUniqueViolation(e, 'admin_users_username_key')) {
      throw new ApiError('این نام کاربری قبلاً استفاده شده است.', 409, 'DUPLICATE_USERNAME');
    }
    throw e;
  }

  await audit({
    actorId: actor.id,
    action: 'ADMIN_USER_CREATE',
    entity: 'AdminUser',
    entityId: created.id,
    meta: { username: created.username, role: created.role },
    ip: clientIp(req),
  });

  return ok({ user: created }, { status: 201 });
});
