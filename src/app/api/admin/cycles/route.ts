import { desc, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { cycleParticipants, evaluationAssignments, evaluationCycles, evaluations } from '@/db/schema';
import { ApiError, clientIp, handler, ok, parseBody, requireApiUser, requireApiWriter } from '@/lib/api';
import { audit } from '@/lib/audit';
import { jalaliStringToDate } from '@/lib/analytics/jalali';
import { cloneCycle, createDefaultQuestions } from '@/lib/cycles';

/** فهرست دوره‌ها به‌همراه شاخص‌های خلاصه، برای صفحهٔ فهرست دوره‌ها */
export const GET = handler(async (req) => {
  await requireApiUser(req);

  const cycles = await getDb().select().from(evaluationCycles).orderBy(desc(evaluationCycles.startDate));

  const partCounts = await getDb()
    .select({ cycleId: cycleParticipants.cycleId, count: sql<number>`count(*)::int` })
    .from(cycleParticipants)
    .groupBy(cycleParticipants.cycleId);
  const asgCounts = await getDb()
    .select({
      cycleId: evaluationAssignments.cycleId,
      total: sql<number>`count(*)::int`,
      completed: sql<number>`count(*) filter (where ${evaluationAssignments.status} = 'COMPLETED')::int`,
    })
    .from(evaluationAssignments)
    .groupBy(evaluationAssignments.cycleId);
  const evalCounts = await getDb()
    .select({ cycleId: evaluations.cycleId, count: sql<number>`count(*)::int` })
    .from(evaluations)
    .where(isNull(evaluations.supersededAt))
    .groupBy(evaluations.cycleId);

  const partMap = new Map(partCounts.map((p) => [p.cycleId, p.count]));
  const asgMap = new Map(asgCounts.map((a) => [a.cycleId, a]));
  const evalMap = new Map(evalCounts.map((e) => [e.cycleId, e.count]));

  const rows = cycles.map((c) => {
    const asg = asgMap.get(c.id);
    const total = asg?.total ?? 0;
    const completed = asg?.completed ?? 0;
    return {
      ...c,
      participantCount: partMap.get(c.id) ?? 0,
      assignmentCount: total,
      evaluationCount: evalMap.get(c.id) ?? 0,
      completionPct: total ? Math.round((completed / total) * 100) : 0,
    };
  });

  return ok(rows);
});

const createSchema = z
  .object({
    cloneFrom: z.string().uuid().optional(),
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
  })
  .strict();

/** ایجاد دورهٔ تازه — ساده یا کپی‌شده از دورهٔ دیگر (cloneFrom) */
export const POST = handler(async (req) => {
  const user = await requireApiWriter(req);
  const ip = clientIp(req);
  const body = await parseBody(req, createSchema);

  const startDate = jalaliStringToDate(body.startDate);
  const endDate = jalaliStringToDate(body.endDate);
  if (!startDate || !endDate) {
    throw new ApiError('قالب تاریخ نامعتبر است. مثال درست: ۱۴۰۵/۰۴/۰۱', 422);
  }
  if (endDate.getTime() <= startDate.getTime()) {
    throw new ApiError('تاریخ پایان باید بعد از تاریخ شروع باشد.', 422);
  }
  let deadline: Date | null = null;
  if (body.deadline) {
    deadline = jalaliStringToDate(body.deadline);
    if (!deadline) throw new ApiError('قالب مهلت ثبت نامعتبر است. مثال درست: ۱۴۰۵/۰۴/۰۱', 422);
  }

  let cycleId: string;
  try {
    if (body.cloneFrom) {
      cycleId = await cloneCycle(body.cloneFrom, {
        title: body.title,
        code: body.code,
        jalaliYear: body.jalaliYear,
        startDate,
        endDate,
      });
      if (deadline) {
        await getDb().update(evaluationCycles).set({ deadline }).where(eq(evaluationCycles.id, cycleId));
      }
    } else {
      const [created] = await getDb()
        .insert(evaluationCycles)
        .values({
          title: body.title,
          code: body.code,
          description: body.description || null,
          jalaliYear: body.jalaliYear,
          startDate,
          endDate,
          deadline,
        })
        .returning({ id: evaluationCycles.id });
      cycleId = created.id;
      await createDefaultQuestions(cycleId);
    }
  } catch (e: unknown) {
    if ((e as { code?: string })?.code === '23505') {
      throw new ApiError('این کد دوره قبلاً استفاده شده است. کد دیگری انتخاب کنید.', 409, 'DUPLICATE_CODE');
    }
    if (e instanceof Error && /دورهٔ مبدأ پیدا نشد/.test(e.message)) {
      throw new ApiError('دورهٔ مبدأ برای کپی پیدا نشد.', 404);
    }
    throw e;
  }

  await audit({
    actorId: user.id,
    action: body.cloneFrom ? 'CYCLE_CLONE' : 'CYCLE_CREATE',
    entity: 'EvaluationCycle',
    entityId: cycleId,
    meta: { title: body.title, code: body.code, cloneFrom: body.cloneFrom ?? null },
    ip,
  });

  return ok({ id: cycleId }, { status: 201 });
});
