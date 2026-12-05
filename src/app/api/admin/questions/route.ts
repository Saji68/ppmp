import { and, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { evaluationCycles, questionOptions, questions } from '@/db/schema';
import {
  ApiError,
  clientIp,
  handler,
  ok,
  parseBody,
  parseQuery,
  requireApiUser,
  requireApiWriter,
} from '@/lib/api';
import { audit } from '@/lib/audit';
import { RELATION_LABEL } from '@/lib/format';

const RELATION_VALUES = ['MANAGER', 'STAKEHOLDER', 'PEER', 'SELF', 'OTHER'] as const;
const QUESTION_TYPES = ['SCALE', 'SINGLE_CHOICE', 'TEXT', 'NUMBER'] as const;

/**
 * دقیقاً یک سوال به‌ازای هر نوع رابطه می‌تواند «مبنای نمره» باشد. appliesTo=null
 * یعنی سوال برای همهٔ انواع رابطه نمایش داده می‌شود، پس با هر سوال مبنای نمرهٔ
 * دیگری (چه اختصاصی چه عمومی) تداخل دارد.
 */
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

const querySchema = z.object({ cycleId: z.string().uuid('شناسهٔ دوره نامعتبر است.') });

/** فهرست سوال‌های یک دوره به‌همراه گزینه‌هایشان */
export const GET = handler(async (req) => {
  await requireApiUser(req);
  const { cycleId } = parseQuery(req, querySchema);

  const qs = await getDb().select().from(questions).where(eq(questions.cycleId, cycleId)).orderBy(questions.order);
  const ids = qs.map((q) => q.id);
  const opts = ids.length
    ? await getDb()
        .select()
        .from(questionOptions)
        .where(inArray(questionOptions.questionId, ids))
        .orderBy(questionOptions.order)
    : [];

  const byQuestion = new Map<string, typeof opts>();
  opts.forEach((o) => {
    const cur = byQuestion.get(o.questionId) || [];
    cur.push(o);
    byQuestion.set(o.questionId, cur);
  });

  return ok(qs.map((q) => ({ ...q, options: byQuestion.get(q.id) || [] })));
});

const createSchema = z.object({
  cycleId: z.string().uuid('شناسهٔ دوره نامعتبر است.'),
  appliesTo: z.enum(RELATION_VALUES).nullable(),
  text: z.string().trim().min(1, 'متن سوال لازم است.').max(500),
  helpText: z.string().trim().max(500).optional().nullable(),
  type: z.enum(QUESTION_TYPES).default('SCALE'),
  required: z.boolean().default(true),
  isPrimaryScore: z.boolean().default(false),
  minValue: z.coerce.number().optional().nullable(),
  maxValue: z.coerce.number().optional().nullable(),
  order: z.coerce.number().int().optional(),
});

/** افزودن سوال تازه به فرم یک دوره */
export const POST = handler(async (req) => {
  const user = await requireApiWriter(req);
  const ip = clientIp(req);
  const body = await parseBody(req, createSchema);

  const [cycle] = await getDb().select().from(evaluationCycles).where(eq(evaluationCycles.id, body.cycleId));
  if (!cycle) throw new ApiError('دوره پیدا نشد.', 404);

  if (body.isPrimaryScore) {
    await assertPrimaryScoreUnique(body.cycleId, body.appliesTo);
  }

  let order = body.order;
  if (order === undefined) {
    const [{ maxOrder }] = await getDb()
      .select({ maxOrder: sql<number>`coalesce(max(${questions.order}), -10)` })
      .from(questions)
      .where(eq(questions.cycleId, body.cycleId));
    order = maxOrder + 10;
  }

  const [created] = await getDb()
    .insert(questions)
    .values({
      cycleId: body.cycleId,
      appliesTo: body.appliesTo,
      order,
      text: body.text,
      helpText: body.helpText || null,
      type: body.type,
      required: body.required,
      isPrimaryScore: body.isPrimaryScore,
      minValue: body.minValue ?? null,
      maxValue: body.maxValue ?? null,
    })
    .returning();

  await audit({
    actorId: user.id,
    action: 'QUESTION_CREATE',
    entity: 'Question',
    entityId: created.id,
    meta: { cycleId: body.cycleId, text: body.text },
    ip,
  });

  return ok(created, { status: 201 });
});
