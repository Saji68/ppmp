import { eq, or } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { employees, evaluations } from '@/db/schema';
import { audit } from '@/lib/audit';
import { ApiError, clientIp, handler, ok, parseBody, requireApiWriter } from '@/lib/api';
import { normText } from '@/lib/analytics/text';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** خطای یکتایی دیتابیس (کد ۲۳۵۰۵ پستگرس) را تشخیص می‌دهد */
function isUniqueViolation(e: unknown, constraint?: string): boolean {
  const err = e as { code?: string; constraint?: string } | null | undefined;
  if (!err || err.code !== '23505') return false;
  return constraint ? err.constraint === constraint : true;
}

const patchSchema = z.object({
  fullName: z.string().trim().min(1, 'نام کامل لازم است.').max(200).optional(),
  personnelCode: z.string().trim().max(50).optional().nullable(),
  position: z.string().trim().max(200).optional().nullable(),
  orgUnitId: z.string().uuid().optional().nullable(),
  email: z.string().trim().max(200).email('ایمیل معتبر نیست.').optional().nullable(),
  note: z.string().trim().max(2000).optional().nullable(),
  active: z.boolean().optional(),
});

export const PATCH = handler(async (req, { params }) => {
  const user = await requireApiWriter(req);
  const { id } = await params;
  if (!UUID_RE.test(id)) throw new ApiError('فرد پیدا نشد.', 404);

  const body = await parseBody(req, patchSchema);

  const [existing] = await getDb().select().from(employees).where(eq(employees.id, id));
  if (!existing) throw new ApiError('فرد پیدا نشد.', 404);

  const patch: Partial<typeof employees.$inferInsert> = { updatedAt: new Date() };
  if (body.fullName !== undefined) {
    patch.fullName = body.fullName;
    patch.normalizedName = normText(body.fullName);
  }
  if (body.personnelCode !== undefined) patch.personnelCode = body.personnelCode?.trim() || null;
  if (body.position !== undefined) patch.position = body.position?.trim() || null;
  if (body.orgUnitId !== undefined) patch.orgUnitId = body.orgUnitId || null;
  if (body.email !== undefined) patch.email = body.email?.trim() || null;
  if (body.note !== undefined) patch.note = body.note?.trim() || null;
  if (body.active !== undefined) {
    patch.active = body.active;
    // فعال‌سازی مجدد، آرشیو را هم برمی‌دارد
    if (body.active) patch.archivedAt = null;
  }

  let updated;
  try {
    [updated] = await getDb().update(employees).set(patch).where(eq(employees.id, id)).returning();
  } catch (e) {
    if (isUniqueViolation(e, 'employees_personnel_code_key')) {
      throw new ApiError('کد پرسنلی تکراری است.', 409, 'DUPLICATE_CODE');
    }
    throw e;
  }

  await audit({
    actorId: user.id,
    action: 'EMPLOYEE_UPDATE',
    entity: 'Employee',
    entityId: id,
    meta: { fields: Object.keys(body) },
    ip: clientIp(req),
  });

  return ok({ employee: updated });
});

/**
 * حذف = آرشیو (نرم): وضعیت غیرفعال می‌شود و archivedAt ثبت می‌گردد؛ ردیف کارمند
 * هرگز واقعاً پاک نمی‌شود چون روابط دیگران ممکن است هنوز به آن اشاره کنند.
 * اگر این فرد سابقهٔ ارزیابی (به‌عنوان ارزیاب یا فرد ارزیابی‌شونده) داشته باشد،
 * حذف مسدود می‌شود تا سابقهٔ ارزیابی گم نشود؛ در آن حالت باید غیرفعال شود.
 */
export const DELETE = handler(async (req, { params }) => {
  const user = await requireApiWriter(req);
  const { id } = await params;
  if (!UUID_RE.test(id)) throw new ApiError('فرد پیدا نشد.', 404);

  const [existing] = await getDb().select().from(employees).where(eq(employees.id, id));
  if (!existing) throw new ApiError('فرد پیدا نشد.', 404);

  const [evalRow] = await getDb()
    .select({ id: evaluations.id })
    .from(evaluations)
    .where(or(eq(evaluations.evaluatorId, id), eq(evaluations.targetId, id)))
    .limit(1);

  if (evalRow) {
    throw new ApiError(
      'این فرد دارای سابقهٔ ارزیابی ثبت‌شده است و امکان حذف او وجود ندارد. به‌جای حذف می‌توانید او را غیرفعال کنید.',
      409,
      'HAS_EVALUATIONS',
    );
  }

  const [archived] = await getDb()
    .update(employees)
    .set({ active: false, archivedAt: new Date(), updatedAt: new Date() })
    .where(eq(employees.id, id))
    .returning();

  await audit({
    actorId: user.id,
    action: 'EMPLOYEE_ARCHIVE',
    entity: 'Employee',
    entityId: id,
    ip: clientIp(req),
  });

  return ok({ employee: archived });
});
