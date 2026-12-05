import { z } from 'zod';
import { getDb } from '@/db';
import { eq } from 'drizzle-orm';
import { evaluations } from '@/db/schema';
import { ApiError, handler, ok, parseBody, requireApiWriter } from '@/lib/api';
import { audit } from '@/lib/audit';
import { deleteEvaluation } from '@/lib/evaluations';

const patchSchema = z.object({
  comment: z.string().max(4000).nullish(),
});

/** ویرایش محدود یک نظر (فقط متن) — نمره از پاسخ گزینه‌ای ساخته می‌شود */
export const PATCH = handler(async (req, ctx) => {
  const user = await requireApiWriter(req);
  const { id } = await ctx.params;
  const body = await parseBody(req, patchSchema);

  const [row] = await getDb().select().from(evaluations).where(eq(evaluations.id, id));
  if (!row) throw new ApiError('نظر پیدا نشد.', 404);

  await getDb()
    .update(evaluations)
    .set({ comment: body.comment?.trim() || null })
    .where(eq(evaluations.id, id));

  await audit({ actorId: user.id, action: 'UPDATE', entity: 'Evaluation', entityId: id });
  return ok({ id });
});

/** حذف یک نظر — تخصیص مربوطه دوباره «تکمیل نشده» می‌شود */
export const DELETE = handler(async (req, ctx) => {
  const user = await requireApiWriter(req);
  const { id } = await ctx.params;
  const row = await deleteEvaluation(id);
  await audit({
    actorId: user.id,
    action: 'DELETE',
    entity: 'Evaluation',
    entityId: id,
    meta: { cycleId: row.cycleId, evaluatorId: row.evaluatorId, targetId: row.targetId },
  });
  return ok({ id });
});
