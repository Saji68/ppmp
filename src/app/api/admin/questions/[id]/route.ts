import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { questionOptions, questions } from '@/db/schema';
import { ApiError, clientIp, handler, ok, parseBody, requireApiUser, requireApiWriter } from '@/lib/api';
import { audit } from '@/lib/audit';
import { RELATION_LABEL } from '@/lib/format';

const RELATION_VALUES = ['MANAGER', 'STAKEHOLDER', 'PEER', 'SELF', 'OTHER'] as const;
const QUESTION_TYPES = ['SCALE', 'SINGLE_CHOICE', 'TEXT', 'NUMBER'] as const;

async function assertPrimaryScoreUnique(
  cycleId: string,
  appliesTo: (typeof RELATION_VALUES)[number] | null,
  excludeId?: string,
) {
  const existing = await getDb()
    .select({ id: questions.id, appliesTo: questions.appliesTo })
    .from(questions)
    .where(and(eq(questions.cycleId, cycleId), eq(questions.isPrimaryScore, true)));

  const conflict = existing.find((q) => {
    if (excludeId && q.id === excludeId) return false;
    if (appliesTo === null || q.appliesTo === null) return true;
    return q.appliesTo === appliesTo;
  });

  if (conflict) {
    const label = appliesTo ? RELATION_LABEL[appliesTo] : 'همهٔ انواع رابطه';
    throw new ApiError(
      `برای «${label}» یک سوالِ مبنای نمره از قبل تعیین شده است. ابتدا آن سوال را از حالت «مبنای نمره» خارج کنید.`,
      409,
      'PRIMARY_SCORE_CONFLICT',
    );
  }
}

async function loadQuestion(id: string) {
  const [q] = await getDb().select().from(questions).where(eq(questions.id, id));
  if (!q) throw new ApiError('سوال پیدا نشد.', 404);
  return q;
}

/** یک سوال به‌همراه گزینه‌هایش */
export const GET = handler(async (req, ctx) => {
  await requireApiUser(req);
  const { id } = await ctx.params;
  const q = await loadQuestion(id);
  const opts = await getDb()
    .select()
    .from(questionOptions)
    .where(eq(questionOptions.questionId, id))
    .orderBy(questionOptions.order);
  return ok({ ...q, options: opts });
});

const patchSchema = z.object({
  appliesTo: z.enum(RELATION_VALUES).nullable().optional(),
  text: z.string().trim().min(1, 'متن سوال لازم است.').max(500).optional(),
  helpText: z.string().trim().max(500).optional().nullable(),
  type: z.enum(QUESTION_TYPES).optional(),
  required: z.boolean().optional(),
  isPrimaryScore: z.boolean().optional(),
  minValue: z.coerce.number().optional().nullable(),
  maxValue: z.coerce.number().optional().nullable(),
  order: z.coerce.number().int().optional(),
});

export const PATCH = handler(async (req, ctx) => {
  const user = await requireApiWriter(req);
  const ip = clientIp(req);
  const { id } = await ctx.params;
  const current = await loadQuestion(id);

  const body = await parseBody(req, patchSchema);

  const nextIsPrimary = body.isPrimaryScore ?? current.isPrimaryScore;
  const nextAppliesTo = body.appliesTo !== undefined ? body.appliesTo : current.appliesTo;
  if (nextIsPrimary) {
    await assertPrimaryScoreUnique(current.cycleId, nextAppliesTo, id);
  }

  const patch: Partial<typeof questions.$inferInsert> = { updatedAt: new Date() };
  if (body.appliesTo !== undefined) patch.appliesTo = body.appliesTo;
  if (body.text !== undefined) patch.text = body.text;
  if (body.helpText !== undefined) patch.helpText = body.helpText || null;
  if (body.type !== undefined) patch.type = body.type;
  if (body.required !== undefined) patch.required = body.required;
  if (body.isPrimaryScore !== undefined) patch.isPrimaryScore = body.isPrimaryScore;
  if (body.minValue !== undefined) patch.minValue = body.minValue;
  if (body.maxValue !== undefined) patch.maxValue = body.maxValue;
  if (body.order !== undefined) patch.order = body.order;

  const [updated] = await getDb().update(questions).set(patch).where(eq(questions.id, id)).returning();

  await audit({ actorId: user.id, action: 'QUESTION_UPDATE', entity: 'Question', entityId: id, meta: body, ip });

  return ok(updated);
});

export const DELETE = handler(async (req, ctx) => {
  const user = await requireApiWriter(req);
  const ip = clientIp(req);
  const { id } = await ctx.params;
  const current = await loadQuestion(id);

  await getDb().delete(questions).where(eq(questions.id, id));

  await audit({
    actorId: user.id,
    action: 'QUESTION_DELETE',
    entity: 'Question',
    entityId: id,
    meta: { text: current.text },
    ip,
  });

  return ok({ id });
});
