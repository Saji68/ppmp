import { and, eq, inArray, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import {
  cycleParticipants,
  employees,
  evaluationAssignments,
  evaluationCycles,
  questionOptions,
  questions,
  relationships,
  type RelationTypeValue,
} from '@/db/schema';
import { SCALES } from '@/lib/analytics/scales';
import { randomToken } from '@/lib/crypto';

/* ------------------------------------------------- سوال‌های پیش‌فرض دوره --- */

/**
 * فرم پیش‌فرض یک دورهٔ تازه — دقیقاً همان مقیاس‌های ابلاغی سازمان
 * (مدیر ۵ سطحی، ذی‌نفع ۴ سطحی، خودارزیابی ۶ سطحی) به‌علاوهٔ دو سوال تشریحی.
 * ادمین می‌تواند بعداً سوال‌ها را ویرایش کند یا سوال تازه بیفزاید.
 */
export async function createDefaultQuestions(cycleId: string) {
  const plan: {
    appliesTo: RelationTypeValue;
    scale: keyof typeof SCALES;
    text: string;
    help: string;
  }[] = [
    {
      appliesTo: 'MANAGER',
      scale: 'mgr',
      text: 'عملکرد این همکار را در انجام کار محوله چگونه ارزیابی می‌کنید؟',
      help: 'گزینه‌ای را انتخاب کنید که بیشترین تطابق را با عملکرد دورهٔ ارزیابی دارد.',
    },
    {
      appliesTo: 'STAKEHOLDER',
      scale: 'stk',
      text: 'این همکار تا چه اندازه انتظارات شما را در همکاری برآورده کرده است؟',
      help: 'ملاک، تجربهٔ همکاری شما در همین دوره است، نه کل سابقهٔ همکاری.',
    },
    {
      appliesTo: 'SELF',
      scale: 'self',
      text: 'عملکرد خود را در این دوره چگونه ارزیابی می‌کنید؟',
      help: 'صادقانه‌ترین ارزیابی، بیشترین کمک را به گفت‌وگوی بعدی با مدیرتان می‌کند.',
    },
  ];

  for (const [i, p] of plan.entries()) {
    const [q] = await getDb()
      .insert(questions)
      .values({
        cycleId,
        appliesTo: p.appliesTo,
        order: i * 10,
        text: p.text,
        helpText: p.help,
        type: 'SCALE',
        required: true,
        isPrimaryScore: true,
      })
      .returning({ id: questions.id });

    const scale = SCALES[p.scale];
    await getDb().insert(questionOptions).values(
      scale.levels.map((lv, idx) => ({
        questionId: q.id,
        order: idx,
        label: lv.text,
        percent: lv.pct,
        level: lv.level,
        excluded: false,
        matchKeys: lv.keys,
      })),
    );
    if (scale.excluded.length) {
      await getDb().insert(questionOptions).values({
        questionId: q.id,
        order: scale.levels.length,
        label: 'ستارهٔ مدیریت دارایی (تعیین‌شده توسط کمیته)',
        percent: null,
        level: null,
        excluded: true,
        matchKeys: scale.excluded,
      });
    }
  }

  /* سوال‌های تشریحی مشترک همهٔ نقش‌ها */
  await getDb().insert(questions).values([
    {
      cycleId,
      appliesTo: null,
      order: 100,
      text: 'مهم‌ترین نقطهٔ قوت این همکار از نظر شما چیست؟',
      helpText: 'یک نمونهٔ مشخص از رفتار یا نتیجهٔ کاری بنویسید.',
      type: 'TEXT',
      required: false,
      isPrimaryScore: false,
    },
    {
      cycleId,
      appliesTo: null,
      order: 110,
      text: 'چه پیشنهادی برای بهبود همکاری با این همکار دارید؟',
      helpText: 'پیشنهاد عملی و قابل اقدام بیشترین ارزش را دارد.',
      type: 'TEXT',
      required: false,
      isPrimaryScore: false,
    },
  ]);
}

/* ------------------------------------------------------ تخصیص ارزیاب‌ها --- */

export interface GenerateResult {
  created: number;
  skipped: number;
  total: number;
}

/**
 * از روی روابط ثبت‌شده، برای هر رابطهٔ فعالِ افرادِ شرکت‌کننده در دوره یک
 * Assignment می‌سازد. تخصیص‌های موجود دست نمی‌خورند.
 */
export async function generateAssignments(cycleId: string): Promise<GenerateResult> {
  const [cycle] = await getDb().select().from(evaluationCycles).where(eq(evaluationCycles.id, cycleId));
  if (!cycle) throw new Error('دوره پیدا نشد.');

  const parts = await getDb()
    .select({
      employeeId: cycleParticipants.employeeId,
      evaluated: cycleParticipants.evaluatedInCycle,
      evaluator: cycleParticipants.evaluatorInCycle,
    })
    .from(cycleParticipants)
    .where(eq(cycleParticipants.cycleId, cycleId));

  const targets = new Set(parts.filter((p) => p.evaluated).map((p) => p.employeeId));
  const evaluators = new Set(parts.filter((p) => p.evaluator).map((p) => p.employeeId));
  if (!targets.size) return { created: 0, skipped: 0, total: 0 };

  const rels = await getDb()
    .select()
    .from(relationships)
    .where(
      and(eq(relationships.active, true), inArray(relationships.targetId, Array.from(targets))),
    );

  const activeEmployees = await getDb()
    .select({ id: employees.id })
    .from(employees)
    .where(eq(employees.active, true));
  const activeSet = new Set(activeEmployees.map((e) => e.id));

  const existing = await getDb()
    .select({
      evaluatorId: evaluationAssignments.evaluatorId,
      targetId: evaluationAssignments.targetId,
    })
    .from(evaluationAssignments)
    .where(eq(evaluationAssignments.cycleId, cycleId));
  const seen = new Set(existing.map((e) => e.evaluatorId + '|' + e.targetId));

  let created = 0;
  let skipped = 0;
  const rows: (typeof evaluationAssignments.$inferInsert)[] = [];

  for (const rel of rels) {
    const key = rel.evaluatorId + '|' + rel.targetId;
    if (seen.has(key)) {
      skipped++;
      continue;
    }
    // ارزیاب باید فعال و در این دوره ارزیاب باشد
    if (!activeSet.has(rel.evaluatorId)) {
      skipped++;
      continue;
    }
    if (evaluators.size && !evaluators.has(rel.evaluatorId)) {
      skipped++;
      continue;
    }
    if (rel.evaluatorId === rel.targetId && !cycle.allowSelfEvaluation) {
      skipped++;
      continue;
    }
    seen.add(key);
    rows.push({
      cycleId,
      evaluatorId: rel.evaluatorId,
      targetId: rel.targetId,
      type: rel.type,
      token: randomToken(18),
    });
    created++;
  }

  /* خودارزیابی، اگر دوره فعالش کرده باشد */
  if (cycle.allowSelfEvaluation) {
    for (const t of targets) {
      const key = t + '|' + t;
      if (seen.has(key) || !activeSet.has(t)) continue;
      seen.add(key);
      rows.push({ cycleId, evaluatorId: t, targetId: t, type: 'SELF', token: randomToken(18) });
      created++;
    }
  }

  for (let i = 0; i < rows.length; i += 200) {
    await getDb().insert(evaluationAssignments).values(rows.slice(i, i + 200)).onConflictDoNothing();
  }

  const [{ count }] = await getDb()
    .select({ count: sql<number>`count(*)::int` })
    .from(evaluationAssignments)
    .where(eq(evaluationAssignments.cycleId, cycleId));

  return { created, skipped, total: count };
}

/* --------------------------------------------------------- کپی یک دوره --- */

export async function cloneCycle(
  sourceId: string,
  data: { title: string; code: string; jalaliYear: number; startDate: Date; endDate: Date },
): Promise<string> {
  const [src] = await getDb().select().from(evaluationCycles).where(eq(evaluationCycles.id, sourceId));
  if (!src) throw new Error('دورهٔ مبدأ پیدا نشد.');

  const [created] = await getDb()
    .insert(evaluationCycles)
    .values({
      title: data.title,
      code: data.code,
      description: src.description,
      jalaliYear: data.jalaliYear,
      startDate: data.startDate,
      endDate: data.endDate,
      status: 'DRAFT',
      anonymity: src.anonymity,
      allowDuplicate: src.allowDuplicate,
      allowSelfEvaluation: src.allowSelfEvaluation,
      publicLinkEnabled: src.publicLinkEnabled,
      weightManager: src.weightManager,
      weightStakeholder: src.weightStakeholder,
      thresholds: src.thresholds,
    })
    .returning({ id: evaluationCycles.id });

  /* سوال‌ها و گزینه‌ها */
  const qs = await getDb().select().from(questions).where(eq(questions.cycleId, sourceId));
  for (const q of qs) {
    const [nq] = await getDb()
      .insert(questions)
      .values({
        cycleId: created.id,
        appliesTo: q.appliesTo,
        order: q.order,
        text: q.text,
        helpText: q.helpText,
        type: q.type,
        required: q.required,
        isPrimaryScore: q.isPrimaryScore,
        minValue: q.minValue,
        maxValue: q.maxValue,
      })
      .returning({ id: questions.id });
    const opts = await getDb().select().from(questionOptions).where(eq(questionOptions.questionId, q.id));
    if (opts.length) {
      await getDb().insert(questionOptions).values(
        opts.map((o) => ({
          questionId: nq.id,
          order: o.order,
          label: o.label,
          percent: o.percent,
          level: o.level,
          excluded: o.excluded,
          matchKeys: o.matchKeys,
        })),
      );
    }
  }

  /* شرکت‌کنندگان */
  const parts = await getDb()
    .select()
    .from(cycleParticipants)
    .where(eq(cycleParticipants.cycleId, sourceId));
  if (parts.length) {
    await getDb().insert(cycleParticipants).values(
      parts.map((p) => ({
        cycleId: created.id,
        employeeId: p.employeeId,
        evaluatedInCycle: p.evaluatedInCycle,
        evaluatorInCycle: p.evaluatorInCycle,
      })),
    );
  }

  return created.id;
}

/** همهٔ کارکنان فعال را به دوره اضافه می‌کند */
export async function addAllActiveEmployees(cycleId: string) {
  const rows = await getDb().select({ id: employees.id }).from(employees).where(eq(employees.active, true));
  if (!rows.length) return 0;
  await getDb()
    .insert(cycleParticipants)
    .values(rows.map((r) => ({ cycleId, employeeId: r.id })))
    .onConflictDoNothing();
  return rows.length;
}
