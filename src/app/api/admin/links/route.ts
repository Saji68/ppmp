import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { cycleParticipants, employees, evaluationCycles, evaluationLinks } from '@/db/schema';
import { ApiError, clientIp, handler, ok, parseBody, requireApiWriter } from '@/lib/api';
import { audit } from '@/lib/audit';
import { randomToken } from '@/lib/crypto';

const createSchema = z
  .object({
    cycleId: z.string().uuid('شناسهٔ دوره نامعتبر است.'),
    type: z.enum(['PUBLIC', 'PERSONAL']),
    evaluatorId: z.string().uuid().optional(),
    bulk: z.boolean().optional(),
    label: z.string().trim().max(200).optional(),
  })
  .refine((v) => v.type === 'PUBLIC' || v.bulk || v.evaluatorId, {
    message: 'برای لینک اختصاصی باید یک ارزیاب انتخاب شود یا حالت گروهی فعال باشد.',
    path: ['evaluatorId'],
  });

/** ساخت لینک عمومی، لینک اختصاصی یک ارزیاب، یا لینک اختصاصی برای همهٔ ارزیاب‌ها */
export const POST = handler(async (req) => {
  const user = await requireApiWriter(req);
  const ip = clientIp(req);
  const body = await parseBody(req, createSchema);

  const [cycle] = await getDb().select().from(evaluationCycles).where(eq(evaluationCycles.id, body.cycleId));
  if (!cycle) throw new ApiError('دوره پیدا نشد.', 404);

  if (body.type === 'PUBLIC') {
    const [created] = await getDb()
      .insert(evaluationLinks)
      .values({
        cycleId: body.cycleId,
        type: 'PUBLIC',
        token: randomToken(18),
        label: body.label?.trim() || `لینک عمومی — ${cycle.title}`,
      })
      .returning();

    await audit({
      actorId: user.id,
      action: 'LINK_CREATE_PUBLIC',
      entity: 'EvaluationLink',
      entityId: created.id,
      meta: { cycleId: body.cycleId },
      ip,
    });
    return ok(created, { status: 201 });
  }

  /* PERSONAL */
  if (body.bulk) {
    const evaluators = await getDb()
      .select({ id: employees.id, name: employees.fullName })
      .from(cycleParticipants)
      .innerJoin(employees, eq(employees.id, cycleParticipants.employeeId))
      .where(and(eq(cycleParticipants.cycleId, body.cycleId), eq(cycleParticipants.evaluatorInCycle, true)));

    if (!evaluators.length) {
      throw new ApiError('هیچ ارزیابی برای این دوره ثبت نشده است.', 422);
    }

    const existing = await getDb()
      .select({ evaluatorId: evaluationLinks.evaluatorId })
      .from(evaluationLinks)
      .where(and(eq(evaluationLinks.cycleId, body.cycleId), eq(evaluationLinks.type, 'PERSONAL')));
    const already = new Set(existing.map((e) => e.evaluatorId));

    const rows = evaluators
      .filter((e) => !already.has(e.id))
      .map((e) => ({
        cycleId: body.cycleId,
        type: 'PERSONAL' as const,
        token: randomToken(18),
        label: `لینک اختصاصی ${e.name}`,
        evaluatorId: e.id,
      }));

    if (rows.length) await getDb().insert(evaluationLinks).values(rows);

    await audit({
      actorId: user.id,
      action: 'LINK_CREATE_PERSONAL_BULK',
      entity: 'EvaluationCycle',
      entityId: body.cycleId,
      meta: { created: rows.length, skipped: evaluators.length - rows.length },
      ip,
    });

    return ok(
      { created: rows.length, skipped: evaluators.length - rows.length, total: evaluators.length },
      { status: 201 },
    );
  }

  const evaluatorId = body.evaluatorId as string;
  const [evaluator] = await getDb().select().from(employees).where(eq(employees.id, evaluatorId));
  if (!evaluator) throw new ApiError('ارزیاب پیدا نشد.', 404);

  const [created] = await getDb()
    .insert(evaluationLinks)
    .values({
      cycleId: body.cycleId,
      type: 'PERSONAL',
      token: randomToken(18),
      label: body.label?.trim() || `لینک اختصاصی ${evaluator.fullName}`,
      evaluatorId,
    })
    .returning();

  await audit({
    actorId: user.id,
    action: 'LINK_CREATE_PERSONAL',
    entity: 'EvaluationLink',
    entityId: created.id,
    meta: { cycleId: body.cycleId, evaluatorId },
    ip,
  });

  return ok(created, { status: 201 });
});
