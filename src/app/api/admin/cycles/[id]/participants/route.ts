import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { cycleParticipants, employees, evaluationCycles } from '@/db/schema';
import { ApiError, clientIp, handler, ok, parseBody, requireApiWriter } from '@/lib/api';
import { audit } from '@/lib/audit';
import { addAllActiveEmployees } from '@/lib/cycles';

async function requireCycle(id: string) {
  const [cycle] = await getDb().select().from(evaluationCycles).where(eq(evaluationCycles.id, id));
  if (!cycle) throw new ApiError('دوره پیدا نشد.', 404);
  return cycle;
}

const addSchema = z.union([
  z.object({ all: z.literal(true) }),
  z.object({
    employeeId: z.string().uuid('شناسهٔ فرد نامعتبر است.'),
    evaluatedInCycle: z.boolean().optional(),
    evaluatorInCycle: z.boolean().optional(),
  }),
]);

/** افزودن یک شرکت‌کننده، یا همهٔ کارکنان فعال با {all:true} */
export const POST = handler(async (req, ctx) => {
  const user = await requireApiWriter(req);
  const ip = clientIp(req);
  const { id: cycleId } = await ctx.params;
  await requireCycle(cycleId);

  const body = await parseBody(req, addSchema);

  if ('all' in body) {
    const count = await addAllActiveEmployees(cycleId);
    await audit({
      actorId: user.id,
      action: 'CYCLE_PARTICIPANTS_ADD_ALL',
      entity: 'EvaluationCycle',
      entityId: cycleId,
      meta: { count },
      ip,
    });
    return ok({ added: count });
  }

  const [emp] = await getDb().select().from(employees).where(eq(employees.id, body.employeeId));
  if (!emp) throw new ApiError('فرد موردنظر پیدا نشد.', 404);

  await getDb()
    .insert(cycleParticipants)
    .values({
      cycleId,
      employeeId: body.employeeId,
      evaluatedInCycle: body.evaluatedInCycle ?? true,
      evaluatorInCycle: body.evaluatorInCycle ?? true,
    })
    .onConflictDoNothing();

  await audit({
    actorId: user.id,
    action: 'CYCLE_PARTICIPANT_ADD',
    entity: 'EvaluationCycle',
    entityId: cycleId,
    meta: { employeeId: body.employeeId, name: emp.fullName },
    ip,
  });

  return ok({ employeeId: body.employeeId });
});

const removeSchema = z.object({ employeeId: z.string().uuid('شناسهٔ فرد نامعتبر است.') });

export const DELETE = handler(async (req, ctx) => {
  const user = await requireApiWriter(req);
  const ip = clientIp(req);
  const { id: cycleId } = await ctx.params;
  await requireCycle(cycleId);

  const body = await parseBody(req, removeSchema);

  await getDb()
    .delete(cycleParticipants)
    .where(and(eq(cycleParticipants.cycleId, cycleId), eq(cycleParticipants.employeeId, body.employeeId)));

  await audit({
    actorId: user.id,
    action: 'CYCLE_PARTICIPANT_REMOVE',
    entity: 'EvaluationCycle',
    entityId: cycleId,
    meta: { employeeId: body.employeeId },
    ip,
  });

  return ok({ employeeId: body.employeeId });
});

const flagsSchema = z.object({
  employeeId: z.string().uuid('شناسهٔ فرد نامعتبر است.'),
  evaluatedInCycle: z.boolean().optional(),
  evaluatorInCycle: z.boolean().optional(),
});

/** تغییر پرچم‌های «ارزیابی‌شونده» / «ارزیاب» برای یک شرکت‌کننده */
export const PATCH = handler(async (req, ctx) => {
  const user = await requireApiWriter(req);
  const ip = clientIp(req);
  const { id: cycleId } = await ctx.params;
  await requireCycle(cycleId);

  const body = await parseBody(req, flagsSchema);
  const patch: Partial<typeof cycleParticipants.$inferInsert> = {};
  if (body.evaluatedInCycle !== undefined) patch.evaluatedInCycle = body.evaluatedInCycle;
  if (body.evaluatorInCycle !== undefined) patch.evaluatorInCycle = body.evaluatorInCycle;

  if (Object.keys(patch).length) {
    await getDb()
      .update(cycleParticipants)
      .set(patch)
      .where(and(eq(cycleParticipants.cycleId, cycleId), eq(cycleParticipants.employeeId, body.employeeId)));
  }

  await audit({
    actorId: user.id,
    action: 'CYCLE_PARTICIPANT_UPDATE',
    entity: 'EvaluationCycle',
    entityId: cycleId,
    meta: { employeeId: body.employeeId, ...patch },
    ip,
  });

  return ok({ employeeId: body.employeeId });
});
