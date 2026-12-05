import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { questionOptions } from '@/db/schema';
import { ApiError, clientIp, handler, ok, parseBody, requireApiWriter } from '@/lib/api';
import { audit } from '@/lib/audit';

async function loadOption(id: string) {
  const [row] = await getDb().select().from(questionOptions).where(eq(questionOptions.id, id));
  if (!row) throw new ApiError('گزینه پیدا نشد.', 404);
  return row;
}

const patchSchema = z.object({
  label: z.string().trim().min(1, 'متن گزینه لازم است.').max(300).optional(),
  percent: z.coerce.number().min(0).max(100).optional().nullable(),
  level: z.coerce.number().int().optional().nullable(),
  excluded: z.boolean().optional(),
  matchKeys: z.array(z.string().trim().min(1)).optional(),
  order: z.coerce.number().int().optional(),
});

export const PATCH = handler(async (req, ctx) => {
  const user = await requireApiWriter(req);
  const ip = clientIp(req);
  const { id } = await ctx.params;
  await loadOption(id);

  const body = await parseBody(req, patchSchema);
  const patch: Partial<typeof questionOptions.$inferInsert> = {};
  if (body.label !== undefined) patch.label = body.label;
  if (body.percent !== undefined) patch.percent = body.percent;
  if (body.level !== undefined) patch.level = body.level;
  if (body.excluded !== undefined) patch.excluded = body.excluded;
  if (body.matchKeys !== undefined) patch.matchKeys = body.matchKeys;
  if (body.order !== undefined) patch.order = body.order;

  const [updated] = await getDb().update(questionOptions).set(patch).where(eq(questionOptions.id, id)).returning();

  await audit({
    actorId: user.id,
    action: 'QUESTION_OPTION_UPDATE',
    entity: 'QuestionOption',
    entityId: id,
    meta: body,
    ip,
  });

  return ok(updated);
});

export const DELETE = handler(async (req, ctx) => {
  const user = await requireApiWriter(req);
  const ip = clientIp(req);
  const { id } = await ctx.params;
  await loadOption(id);

  await getDb().delete(questionOptions).where(eq(questionOptions.id, id));

  await audit({ actorId: user.id, action: 'QUESTION_OPTION_DELETE', entity: 'QuestionOption', entityId: id, ip });

  return ok({ id });
});
