import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { calibrationDecisions, employees, evaluationCycles } from '@/db/schema';
import { ApiError, clientIp, handler, ok, parseBody, requireApiWriter } from '@/lib/api';
import { audit } from '@/lib/audit';

const DECISION_STATUSES = ['NONE', 'APPROVED_MANAGER', 'APPROVED_CALIBRATION', 'CHANGED'] as const;

const bodySchema = z
  .object({
    cycleId: z.string().uuid('شناسهٔ دوره نامعتبر است.'),
    employeeId: z.string().uuid('شناسهٔ فرد نامعتبر است.'),
    status: z.enum(DECISION_STATUSES),
    approvedScore: z.coerce
      .number()
      .min(0, 'نمره باید بین ۰ تا ۱۰۰ باشد.')
      .max(100, 'نمره باید بین ۰ تا ۱۰۰ باشد.')
      .optional()
      .nullable(),
    note: z.string().trim().max(1000).optional().nullable(),
  })
  .refine((v) => v.status !== 'CHANGED' || (v.approvedScore !== null && v.approvedScore !== undefined), {
    message: 'برای وضعیت «تغییر کرده» باید نمرهٔ تأییدشده را وارد کنید.',
    path: ['approvedScore'],
  });

/**
 * ثبت/به‌روزرسانی تصمیم کالیبراسیون یک نفر در یک دوره (کلید یکتا: دوره + فرد).
 * POST و PATCH هر دو همین عملیات Upsert را انجام می‌دهند.
 */
async function upsertDecision(req: Request) {
  const user = await requireApiWriter(req);
  const ip = clientIp(req);
  const body = await parseBody(req, bodySchema);

  const [cycle] = await getDb()
    .select({ id: evaluationCycles.id })
    .from(evaluationCycles)
    .where(eq(evaluationCycles.id, body.cycleId));
  if (!cycle) throw new ApiError('دوره پیدا نشد.', 404);

  const [emp] = await getDb().select({ id: employees.id }).from(employees).where(eq(employees.id, body.employeeId));
  if (!emp) throw new ApiError('فرد موردنظر پیدا نشد.', 404);

  // نمرهٔ تأییدشده فقط برای وضعیت «تغییر کرده» معنا دارد؛ در حالت‌های دیگر
  // نمرهٔ نهاییِ محاسبه‌شده مبنا است و در موتور تحلیل از روی وضعیت بازسازی می‌شود.
  const approvedScore = body.status === 'CHANGED' ? (body.approvedScore ?? null) : null;
  const note = body.note?.trim() || null;

  const [decision] = await getDb()
    .insert(calibrationDecisions)
    .values({
      cycleId: body.cycleId,
      employeeId: body.employeeId,
      status: body.status,
      approvedScore,
      note,
      decidedById: user.id,
      decidedAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [calibrationDecisions.cycleId, calibrationDecisions.employeeId],
      set: {
        status: body.status,
        approvedScore,
        note,
        decidedById: user.id,
        decidedAt: new Date(),
        updatedAt: new Date(),
      },
    })
    .returning();

  await audit({
    actorId: user.id,
    action: 'CALIBRATION_DECISION_SET',
    entity: 'Employee',
    entityId: body.employeeId,
    meta: { cycleId: body.cycleId, status: body.status, approvedScore },
    ip,
  });

  return ok({ decision });
}

export const POST = handler((req) => upsertDecision(req));
export const PATCH = handler((req) => upsertDecision(req));
