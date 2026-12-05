import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { adminUsers } from '@/db/schema';
import { audit } from '@/lib/audit';
import { ApiError, clientIp, handler, ok, parseBody, requireApiWriter } from '@/lib/api';
import { hashPassword } from '@/lib/crypto';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

/** تعداد مدیرهای فعال، به‌جز شناسهٔ داده‌شده (برای بررسی «حداقل یک ادمین») */
async function activeAdminCountExcluding(excludeId: string): Promise<number> {
  const rows = await getDb()
    .select({ id: adminUsers.id })
    .from(adminUsers)
    .where(and(eq(adminUsers.role, 'ADMIN'), eq(adminUsers.active, true)));
  return rows.filter((r) => r.id !== excludeId).length;
}

const patchSchema = z
  .object({
    name: z.string().trim().min(1, 'نام لازم است.').max(200).optional(),
    email: z.string().trim().max(200).email('ایمیل معتبر نیست.').optional().nullable(),
    role: z.enum(['ADMIN', 'VIEWER']).optional(),
    active: z.boolean().optional(),
    password: z.string().min(8, 'رمز عبور حداقل ۸ نویسه باشد.').max(200).optional(),
  })
  .strict();

export const PATCH = handler(async (req, { params }) => {
  const actor = await requireApiWriter(req);
  const { id } = await params;
  if (!UUID_RE.test(id)) throw new ApiError('کاربر پیدا نشد.', 404);

  const body = await parseBody(req, patchSchema);
  const [existing] = await getDb().select().from(adminUsers).where(eq(adminUsers.id, id));
  if (!existing) throw new ApiError('کاربر پیدا نشد.', 404);

  // یک ادمین نمی‌تواند خودش را غیرفعال کند یا نقش خودش را پایین بیاورد — تا سامانه هرگز بدون دسترسی نماند
  if (id === actor.id) {
    if (body.active === false) throw new ApiError('نمی‌توانید حساب خودتان را غیرفعال کنید.', 422);
    if (body.role && body.role !== 'ADMIN') throw new ApiError('نمی‌توانید نقش خودتان را تغییر دهید.', 422);
  }

  const willDeactivate = existing.role === 'ADMIN' && existing.active && body.active === false;
  const willDemote = existing.role === 'ADMIN' && existing.active && body.role === 'VIEWER';
  if (willDeactivate || willDemote) {
    const remaining = await activeAdminCountExcluding(id);
    if (remaining < 1) {
      throw new ApiError('باید دست‌کم یک مدیر فعال در سامانه باقی بماند.', 422, 'LAST_ADMIN');
    }
  }

  const patch: Partial<typeof adminUsers.$inferInsert> = { updatedAt: new Date() };
  if (body.name !== undefined) patch.name = body.name;
  if (body.email !== undefined) patch.email = body.email?.trim() || null;
  if (body.role !== undefined) patch.role = body.role;
  if (body.active !== undefined) patch.active = body.active;
  if (body.password) {
    patch.passwordHash = await hashPassword(body.password);
    patch.mustChangePass = false;
    patch.failedAttempts = 0;
    patch.lockedUntil = null;
  }

  const [updated] = await getDb().update(adminUsers).set(patch).where(eq(adminUsers.id, id)).returning(PUBLIC_COLUMNS);

  await audit({
    actorId: actor.id,
    action: 'ADMIN_USER_UPDATE',
    entity: 'AdminUser',
    entityId: id,
    meta: { fields: Object.keys(body).filter((k) => k !== 'password') },
    ip: clientIp(req),
  });

  return ok({ user: updated });
});

/** حذف واقعی — نشست‌ها با cascade پاک می‌شوند و ارجاع‌های تاریخی (گزارش حسابرسی، تصمیم‌های کالیبراسیون) با set-null باقی می‌مانند */
export const DELETE = handler(async (req, { params }) => {
  const actor = await requireApiWriter(req);
  const { id } = await params;
  if (!UUID_RE.test(id)) throw new ApiError('کاربر پیدا نشد.', 404);
  if (id === actor.id) throw new ApiError('نمی‌توانید حساب خودتان را حذف کنید.', 422);

  const [existing] = await getDb().select().from(adminUsers).where(eq(adminUsers.id, id));
  if (!existing) throw new ApiError('کاربر پیدا نشد.', 404);

  if (existing.role === 'ADMIN' && existing.active) {
    const remaining = await activeAdminCountExcluding(id);
    if (remaining < 1) throw new ApiError('باید دست‌کم یک مدیر فعال در سامانه باقی بماند.', 422, 'LAST_ADMIN');
  }

  await getDb().delete(adminUsers).where(eq(adminUsers.id, id));

  await audit({
    actorId: actor.id,
    action: 'ADMIN_USER_DELETE',
    entity: 'AdminUser',
    entityId: id,
    meta: { username: existing.username },
    ip: clientIp(req),
  });

  return ok({ id });
});
