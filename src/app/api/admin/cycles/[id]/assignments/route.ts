import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { employees, evaluationAssignments, evaluationCycles } from '@/db/schema';
import { ApiError, clientIp, handler, ok, parseBody, requireApiWriter } from '@/lib/api';
import { audit } from '@/lib/audit';
import { generateAssignments } from '@/lib/cycles';
import { randomToken } from '@/lib/crypto';

const RELATION_VALUES = ['MANAGER', 'STAKEHOLDER', 'PEER', 'SELF', 'OTHER'] as const;

async function requireCycle(id: string) {
  const [cycle] = await getDb().select().from(evaluationCycles).where(eq(evaluationCycles.id, id));
  if (!cycle) throw new ApiError('دوره پیدا نشد.', 404);
  return cycle;
}

const bodySchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('generate') }),
  z.object({
    action: z.literal('create'),
    evaluatorId: z.string().uuid('شناسهٔ ارزیاب نامعتبر است.'),
    targetId: z.string().uuid('شناسهٔ فرد نامعتبر است.'),
    type: z.enum(RELATION_VALUES),
  }),
]);

/** تولید خودکار تخصیص‌ها از روی روابط، یا افزودن دستی یک تخصیص */
export const POST = handler(async (req, ctx) => {
  const user = await requireApiWriter(req);
  const ip = clientIp(req);
  const { id: cycleId } = await ctx.params;
  await requireCycle(cycleId);

  const body = await parseBody(req, bodySchema);

  if (body.action === 'generate') {
    const result = await generateAssignments(cycleId);
    await audit({
      actorId: user.id,
      action: 'CYCLE_ASSIGNMENTS_GENERATE',
      entity: 'EvaluationCycle',
      entityId: cycleId,
      meta: { created: result.created, skipped: result.skipped, total: result.total },
      ip,
    });
    return ok(result);
  }

  if (body.evaluatorId === body.targetId && body.type !== 'SELF') {
    throw new ApiError('برای خودارزیابی باید نوع رابطه «خودارزیابی» انتخاب شود.', 422);
  }

  const [evaluator] = await getDb().select().from(employees).where(eq(employees.id, body.evaluatorId));
  if (!evaluator) throw new ApiError('ارزیاب پیدا نشد.', 404);
  const [target] = await getDb().select().from(employees).where(eq(employees.id, body.targetId));
  if (!target) throw new ApiError('فرد موردِ ارزیابی پیدا نشد.', 404);

  let created: typeof evaluationAssignments.$inferSelect;
  try {
    const rows = await getDb()
      .insert(evaluationAssignments)
      .values({
        cycleId,
        evaluatorId: body.evaluatorId,
        targetId: body.targetId,
        type: body.type,
        token: randomToken(18),
      })
      .returning();
    created = rows[0];
  } catch (e: unknown) {
    if ((e as { code?: string })?.code === '23505') {
      throw new ApiError('این تخصیص پیش‌تر ثبت شده است.', 409, 'DUPLICATE_ASSIGNMENT');
    }
    throw e;
  }

  await audit({
    actorId: user.id,
    action: 'CYCLE_ASSIGNMENT_CREATE',
    entity: 'EvaluationAssignment',
    entityId: created.id,
    meta: { evaluatorId: body.evaluatorId, targetId: body.targetId, type: body.type },
    ip,
  });

  return ok(created, { status: 201 });
});

const deleteSchema = z.object({ id: z.string().uuid('شناسهٔ تخصیص نامعتبر است.') });

export const DELETE = handler(async (req, ctx) => {
  const user = await requireApiWriter(req);
  const ip = clientIp(req);
  const { id: cycleId } = await ctx.params;
  await requireCycle(cycleId);

  const body = await parseBody(req, deleteSchema);

  const [row] = await getDb().select().from(evaluationAssignments).where(eq(evaluationAssignments.id, body.id));
  if (!row || row.cycleId !== cycleId) throw new ApiError('تخصیص پیدا نشد.', 404);

  await getDb().delete(evaluationAssignments).where(eq(evaluationAssignments.id, body.id));

  await audit({
    actorId: user.id,
    action: 'CYCLE_ASSIGNMENT_DELETE',
    entity: 'EvaluationAssignment',
    entityId: body.id,
    meta: { cycleId },
    ip,
  });

  return ok({ id: body.id });
});
