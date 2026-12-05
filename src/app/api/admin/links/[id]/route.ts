import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { evaluationLinks } from '@/db/schema';
import { ApiError, clientIp, handler, ok, parseBody, requireApiWriter } from '@/lib/api';
import { audit } from '@/lib/audit';

async function loadLink(id: string) {
  const [row] = await getDb().select().from(evaluationLinks).where(eq(evaluationLinks.id, id));
  if (!row) throw new ApiError('لینک پیدا نشد.', 404);
  return row;
}

const patchSchema = z.object({ active: z.boolean() });

/** فعال/غیرفعال کردن یک لینک (بدون حذف آن) */
export const PATCH = handler(async (req, ctx) => {
  const user = await requireApiWriter(req);
  const ip = clientIp(req);
  const { id } = await ctx.params;
  await loadLink(id);

  const body = await parseBody(req, patchSchema);

  const [updated] = await getDb()
    .update(evaluationLinks)
    .set({ active: body.active })
    .where(eq(evaluationLinks.id, id))
    .returning();

  await audit({
    actorId: user.id,
    action: body.active ? 'LINK_ACTIVATE' : 'LINK_DEACTIVATE',
    entity: 'EvaluationLink',
    entityId: id,
    ip,
  });

  return ok(updated);
});

export const DELETE = handler(async (req, ctx) => {
  const user = await requireApiWriter(req);
  const ip = clientIp(req);
  const { id } = await ctx.params;
  await loadLink(id);

  await getDb().delete(evaluationLinks).where(eq(evaluationLinks.id, id));

  await audit({ actorId: user.id, action: 'LINK_DELETE', entity: 'EvaluationLink', entityId: id, ip });

  return ok({ id });
});
