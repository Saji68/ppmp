import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { evaluationCycles, evaluations } from '@/db/schema';
import { ApiError, clientIp, handler, ok, parseBody, requireApiWriter } from '@/lib/api';
import { audit } from '@/lib/audit';
import { jalaliStringToDate } from '@/lib/analytics/jalali';
import type { Thresholds } from '@/lib/analytics/compute';

const thresholdOverrideSchema = z.object({
  hiMean: z.coerce.number().min(0).max(100).optional().nullable(),
  hiMin: z.coerce.number().min(0).max(100).optional().nullable(),
  loMaxScore: z.coerce.number().min(0).max(100).optional().nullable(),
  gapMgrStk: z.coerce.number().min(0).max(100).optional().nullable(),
  minVotes: z.coerce.number().int().min(1).max(50).optional().nullable(),
  leniency: z.coerce.number().min(0).max(100).optional().nullable(),
});

const settingsSchema = z
  .object({
    title: z.string().trim().min(1, 'عنوان دوره لازم است.').max(200),
    code: z.string().trim().min(1, 'کد دوره لازم است.').max(60, 'کد دوره حداکثر ۶۰ نویسه است.'),
    description: z.string().trim().max(2000).optional().nullable(),
    jalaliYear: z.coerce
      .number()
      .int()
      .min(1300, 'سال شمسی نامعتبر است.')
      .max(1500, 'سال شمسی نامعتبر است.'),
    startDate: z.string().min(1, 'تاریخ شروع لازم است.'),
    endDate: z.string().min(1, 'تاریخ پایان لازم است.'),
    deadline: z.string().trim().optional().nullable(),
    status: z.enum(['DRAFT', 'ACTIVE', 'CLOSED']),
    anonymity: z.enum(['NAMED', 'ANONYMOUS']),
    allowDuplicate: z.boolean(),
    allowSelfEvaluation: z.boolean(),
    publicLinkEnabled: z.boolean(),
    weightManager: z.coerce.number().min(0).max(1),
    weightStakeholder: z.coerce.number().min(0).max(1),
    thresholds: thresholdOverrideSchema.optional(),
  })
  .refine((v) => Math.abs(v.weightManager + v.weightStakeholder - 1) < 0.001, {
    message: 'مجموع وزن مدیر مستقیم و ذی‌نفعان باید برابر ۱ باشد.',
    path: ['weightStakeholder'],
  });

async function loadCycle(id: string) {
  const [cycle] = await getDb().select().from(evaluationCycles).where(eq(evaluationCycles.id, id));
  if (!cycle) throw new ApiError('دوره پیدا نشد.', 404);
  return cycle;
}

/** ذخیرهٔ کامل تنظیمات دوره (فرم «تنظیمات» همیشه همهٔ مقادیر را می‌فرستد) */
export const PATCH = handler(async (req, ctx) => {
  const user = await requireApiWriter(req);
  const ip = clientIp(req);
  const { id } = await ctx.params;
  await loadCycle(id);

  const body = await parseBody(req, settingsSchema);

  const startDate = jalaliStringToDate(body.startDate);
  const endDate = jalaliStringToDate(body.endDate);
  if (!startDate || !endDate) throw new ApiError('قالب تاریخ نامعتبر است. مثال درست: ۱۴۰۵/۰۴/۰۱', 422);
  if (endDate.getTime() <= startDate.getTime()) {
    throw new ApiError('تاریخ پایان باید بعد از تاریخ شروع باشد.', 422);
  }
  let deadline: Date | null = null;
  if (body.deadline) {
    deadline = jalaliStringToDate(body.deadline);
    if (!deadline) throw new ApiError('قالب مهلت ثبت نامعتبر است. مثال درست: ۱۴۰۵/۰۴/۰۱', 422);
  }

  const overrides: Partial<Thresholds> = {};
  if (body.thresholds) {
    for (const [k, v] of Object.entries(body.thresholds)) {
      if (v !== null && v !== undefined) (overrides as Record<string, number>)[k] = v;
    }
  }

  try {
    await getDb()
      .update(evaluationCycles)
      .set({
        title: body.title,
        code: body.code,
        description: body.description || null,
        jalaliYear: body.jalaliYear,
        startDate,
        endDate,
        deadline,
        status: body.status,
        anonymity: body.anonymity,
        allowDuplicate: body.allowDuplicate,
        allowSelfEvaluation: body.allowSelfEvaluation,
        publicLinkEnabled: body.publicLinkEnabled,
        weightManager: body.weightManager,
        weightStakeholder: body.weightStakeholder,
        thresholds: Object.keys(overrides).length ? overrides : null,
        updatedAt: new Date(),
      })
      .where(eq(evaluationCycles.id, id));
  } catch (e: unknown) {
    if ((e as { code?: string })?.code === '23505') {
      throw new ApiError('این کد دوره قبلاً استفاده شده است. کد دیگری انتخاب کنید.', 409, 'DUPLICATE_CODE');
    }
    throw e;
  }

  await audit({
    actorId: user.id,
    action: 'CYCLE_UPDATE',
    entity: 'EvaluationCycle',
    entityId: id,
    meta: { title: body.title, status: body.status },
    ip,
  });

  return ok({ id });
});

/** حذف دوره — اگر نظری برای آن ثبت شده باشد مسدود می‌شود */
export const DELETE = handler(async (req, ctx) => {
  const user = await requireApiWriter(req);
  const ip = clientIp(req);
  const { id } = await ctx.params;
  const cycle = await loadCycle(id);

  const [hasEval] = await getDb()
    .select({ id: evaluations.id })
    .from(evaluations)
    .where(eq(evaluations.cycleId, id))
    .limit(1);
  if (hasEval) {
    throw new ApiError('این دوره دارای نظر ثبت‌شده است و نمی‌توان آن را حذف کرد.', 409, 'HAS_EVALUATIONS');
  }

  await getDb().delete(evaluationCycles).where(eq(evaluationCycles.id, id));

  await audit({
    actorId: user.id,
    action: 'CYCLE_DELETE',
    entity: 'EvaluationCycle',
    entityId: id,
    meta: { title: cycle.title },
    ip,
  });

  return ok({ id });
});
