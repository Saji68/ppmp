import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { questionOptions, questions } from '@/db/schema';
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

const querySchema = z.object({ questionId: z.string().uuid('شناسهٔ سوال نامعتبر است.') });

export const GET = handler(async (req) => {
  await requireApiUser(req);
  const { questionId } = parseQuery(req, querySchema);
  const opts = await getDb()
    .select()
    .from(questionOptions)
    .where(eq(questionOptions.questionId, questionId))
    .orderBy(questionOptions.order);
  return ok(opts);
});

const createSchema = z.object({
  questionId: z.string().uuid('شناسهٔ سوال نامعتبر است.'),
  label: z.string().trim().min(1, 'متن گزینه لازم است.').max(300),
  percent: z.coerce.number().min(0).max(100).optional().nullable(),
  level: z.coerce.number().int().optional().nullable(),
  excluded: z.boolean().default(false),
  matchKeys: z.array(z.string().trim().min(1)).default([]),
  order: z.coerce.number().int().optional(),
});

/** افزودن گزینهٔ تازه به یک سوال */
export const POST = handler(async (req) => {
  const user = await requireApiWriter(req);
  const ip = clientIp(req);
  const body = await parseBody(req, createSchema);

  const [question] = await getDb().select().from(questions).where(eq(questions.id, body.questionId));
  if (!question) throw new ApiError('سوال پیدا نشد.', 404);

  let order = body.order;
  if (order === undefined) {
    const [{ maxOrder }] = await getDb()
      .select({ maxOrder: sql<number>`coalesce(max(${questionOptions.order}), -1)` })
      .from(questionOptions)
      .where(eq(questionOptions.questionId, body.questionId));
    order = maxOrder + 1;
  }

  const [created] = await getDb()
    .insert(questionOptions)
    .values({
      questionId: body.questionId,
      order,
      label: body.label,
      percent: body.percent ?? null,
      level: body.level ?? null,
      excluded: body.excluded,
      matchKeys: body.matchKeys,
    })
    .returning();

  await audit({
    actorId: user.id,
    action: 'QUESTION_OPTION_CREATE',
    entity: 'QuestionOption',
    entityId: created.id,
    meta: { questionId: body.questionId, label: body.label },
    ip,
  });

  return ok(created, { status: 201 });
});
