import { and, desc, eq, isNull } from 'drizzle-orm';
import { getDb } from '@/db';
import {
  evaluationAnswers,
  evaluationAssignments,
  evaluationCycles,
  evaluations,
  questionOptions,
  questions,
  type RelationTypeValue,
} from '@/db/schema';
import { ApiError } from './api';

export interface SubmittedAnswer {
  questionId: string;
  optionId?: string | null;
  valueText?: string | null;
  valueNumber?: number | null;
}

export interface SubmitInput {
  cycleId: string;
  evaluatorId: string;
  targetId: string;
  type: RelationTypeValue;
  answers: SubmittedAnswer[];
  assignmentId?: string | null;
  source?: 'FORM' | 'JIRA_IMPORT' | 'EXCEL_IMPORT' | 'MANUAL';
  externalKey?: string | null;
  submittedAt?: Date;
  ipHash?: string | null;
  userAgent?: string | null;
  /** اجازهٔ ثبت مجدد؛ اگر دوره اجازه ندهد، خطا داده می‌شود */
  allowResubmit?: boolean;
}

/** سوال‌های یک نوع رابطه در یک دوره، همراه گزینه‌ها */
export async function getFormQuestions(cycleId: string, type: RelationTypeValue) {
  const qs = await getDb()
    .select()
    .from(questions)
    .where(eq(questions.cycleId, cycleId))
    .orderBy(questions.order);

  const applicable = qs.filter((q) => q.appliesTo === null || q.appliesTo === type);
  if (!applicable.length) return [];

  const opts = await getDb().select().from(questionOptions).orderBy(questionOptions.order);
  const byQuestion = new Map<string, typeof opts>();
  opts.forEach((o) => {
    const cur = byQuestion.get(o.questionId) || [];
    cur.push(o);
    byQuestion.set(o.questionId, cur);
  });

  return applicable.map((q) => ({ ...q, options: byQuestion.get(q.id) || [] }));
}

/**
 * ثبت یک ارزیابی.
 *  - نمرهٔ درصدی از سوالِ «مبنای نمره» ساخته می‌شود.
 *  - متن همهٔ پاسخ‌های تشریحی در ستون comment جمع می‌شود (برای تحلیل متن).
 *  - قید یکتا بودن (دوره، ارزیاب، فرد) در سطح دیتابیس اعمال می‌شود؛ ثبت مجدد
 *    فقط وقتی ممکن است که دوره اجازه داده باشد و آن‌وقت نسخهٔ قبلی
 *    superseded علامت می‌خورد.
 */
export async function submitEvaluation(input: SubmitInput) {
  const [cycle] = await getDb()
    .select()
    .from(evaluationCycles)
    .where(eq(evaluationCycles.id, input.cycleId));
  if (!cycle) throw new ApiError('دورهٔ ارزیابی پیدا نشد.', 404);

  const formQuestions = await getFormQuestions(input.cycleId, input.type);
  const qById = new Map(formQuestions.map((q) => [q.id, q]));

  /* --- اعتبارسنجی پاسخ‌ها --- */
  const clean: SubmittedAnswer[] = [];
  for (const a of input.answers) {
    const q = qById.get(a.questionId);
    if (!q) throw new ApiError('پاسخی برای سوالی خارج از این فرم ارسال شده است.', 422);
    if (q.type === 'SCALE' || q.type === 'SINGLE_CHOICE') {
      if (!a.optionId) {
        if (q.required) throw new ApiError(`به سوال «${q.text}» پاسخ داده نشده است.`, 422);
        continue;
      }
      const opt = q.options.find((o) => o.id === a.optionId);
      if (!opt) throw new ApiError('گزینهٔ انتخاب‌شده معتبر نیست.', 422);
      clean.push({ questionId: q.id, optionId: opt.id });
    } else if (q.type === 'TEXT') {
      const v = (a.valueText || '').trim();
      if (!v) {
        if (q.required) throw new ApiError(`به سوال «${q.text}» پاسخ داده نشده است.`, 422);
        continue;
      }
      if (v.length > 4000) throw new ApiError('متن پاسخ بیش از حد مجاز است.', 422);
      clean.push({ questionId: q.id, valueText: v });
    } else if (q.type === 'NUMBER') {
      const n = a.valueNumber;
      if (n === null || n === undefined || !isFinite(n)) {
        if (q.required) throw new ApiError(`به سوال «${q.text}» پاسخ داده نشده است.`, 422);
        continue;
      }
      if (q.minValue !== null && n < q.minValue) throw new ApiError('عدد واردشده کوچک‌تر از حد مجاز است.', 422);
      if (q.maxValue !== null && n > q.maxValue) throw new ApiError('عدد واردشده بزرگ‌تر از حد مجاز است.', 422);
      clean.push({ questionId: q.id, valueNumber: n });
    }
  }

  const answered = new Set(clean.map((c) => c.questionId));
  for (const q of formQuestions) {
    if (q.required && !answered.has(q.id)) {
      throw new ApiError(`به سوال «${q.text}» پاسخ داده نشده است.`, 422);
    }
  }

  /* --- نمره و متن --- */
  let score: number | null = null;
  let scoreLevel: number | null = null;
  let scoreMax: number | null = null;
  const texts: string[] = [];

  for (const c of clean) {
    const q = qById.get(c.questionId)!;
    if (c.optionId) {
      const opt = q.options.find((o) => o.id === c.optionId)!;
      if (q.isPrimaryScore && !opt.excluded && opt.percent !== null) {
        score = opt.percent;
        scoreLevel = opt.level;
        scoreMax = q.options.filter((o) => !o.excluded).length;
      }
    }
    if (c.valueText) texts.push(c.valueText);
  }

  const comment = texts.join(' — ') || null;

  /* --- ثبت مجدد --- */
  const [previous] = await getDb()
    .select({ id: evaluations.id, revision: evaluations.revision })
    .from(evaluations)
    .where(
      and(
        eq(evaluations.cycleId, input.cycleId),
        eq(evaluations.evaluatorId, input.evaluatorId),
        eq(evaluations.targetId, input.targetId),
        isNull(evaluations.supersededAt),
      ),
    )
    .orderBy(desc(evaluations.revision))
    .limit(1);

  if (previous) {
    const allowed = input.allowResubmit ?? cycle.allowDuplicate;
    if (!allowed) {
      throw new ApiError(
        'برای این همکار قبلاً نظر شما ثبت شده است. اگر نیاز به اصلاح دارید با مدیر سامانه تماس بگیرید.',
        409,
        'DUPLICATE',
      );
    }
    await getDb()
      .update(evaluations)
      .set({ supersededAt: new Date() })
      .where(eq(evaluations.id, previous.id));
  }

  const [created] = await getDb()
    .insert(evaluations)
    .values({
      cycleId: input.cycleId,
      assignmentId: input.assignmentId ?? null,
      evaluatorId: input.evaluatorId,
      targetId: input.targetId,
      type: input.type,
      score,
      scoreLevel,
      scoreMax,
      comment,
      source: input.source ?? 'FORM',
      revision: previous ? previous.revision + 1 : 1,
      externalKey: input.externalKey ?? null,
      submittedAt: input.submittedAt ?? new Date(),
      ipHash: input.ipHash ?? null,
      userAgent: input.userAgent?.slice(0, 250) ?? null,
    })
    .returning();

  if (clean.length) {
    await getDb().insert(evaluationAnswers).values(
      clean.map((c) => ({
        evaluationId: created.id,
        questionId: c.questionId,
        optionId: c.optionId ?? null,
        valueText: c.valueText ?? null,
        valueNumber: c.valueNumber ?? null,
      })),
    );
  }

  if (input.assignmentId) {
    await getDb()
      .update(evaluationAssignments)
      .set({ status: 'COMPLETED', completedAt: created.submittedAt })
      .where(eq(evaluationAssignments.id, input.assignmentId));
  } else {
    await getDb()
      .update(evaluationAssignments)
      .set({ status: 'COMPLETED', completedAt: created.submittedAt })
      .where(
        and(
          eq(evaluationAssignments.cycleId, input.cycleId),
          eq(evaluationAssignments.evaluatorId, input.evaluatorId),
          eq(evaluationAssignments.targetId, input.targetId),
        ),
      );
  }

  return created;
}

/** بازگرداندن وضعیت تخصیص به «تکمیل نشده» پس از حذف نظر */
export async function deleteEvaluation(evaluationId: string) {
  const [row] = await getDb().select().from(evaluations).where(eq(evaluations.id, evaluationId));
  if (!row) throw new ApiError('نظر پیدا نشد.', 404);
  await getDb().delete(evaluations).where(eq(evaluations.id, evaluationId));

  const [remaining] = await getDb()
    .select({ id: evaluations.id })
    .from(evaluations)
    .where(
      and(
        eq(evaluations.cycleId, row.cycleId),
        eq(evaluations.evaluatorId, row.evaluatorId),
        eq(evaluations.targetId, row.targetId),
        isNull(evaluations.supersededAt),
      ),
    )
    .limit(1);

  if (!remaining) {
    await getDb()
      .update(evaluationAssignments)
      .set({ status: 'PENDING', completedAt: null })
      .where(
        and(
          eq(evaluationAssignments.cycleId, row.cycleId),
          eq(evaluationAssignments.evaluatorId, row.evaluatorId),
          eq(evaluationAssignments.targetId, row.targetId),
        ),
      );
  }
  return row;
}
