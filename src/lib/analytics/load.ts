/* ============================================================================
 *  لایهٔ اتصال دیتابیس به موتور تحلیل
 *
 *      Database → (این فایل) → Analytics Engine → Dashboard / Reports / Export
 *
 *  هیچ مسیر دیگری برای رسیدن داده به داشبورد وجود ندارد؛ فایل اکسل و HTML جیرا
 *  فقط از طریق Import وارد دیتابیس می‌شوند.
 * ==========================================================================*/

import { and, eq, isNull } from 'drizzle-orm';
import { getDb } from '@/db';
import {
  calibrationDecisions,
  employees,
  evaluationAnswers,
  evaluationAssignments,
  evaluationCycles,
  evaluations,
  orgUnits,
  questions,
} from '@/db/schema';
import { compute, type ComputeInput, type ComputeResult, type InDecision, type Thresholds } from './compute';

export interface CycleAnalytics {
  cycle: typeof evaluationCycles.$inferSelect;
  result: ComputeResult;
}

/** همهٔ دادهٔ لازم یک دوره را می‌خواند و موتور تحلیل را اجرا می‌کند */
export async function analyzeCycle(cycleId: string): Promise<CycleAnalytics | null> {
  const [cycle] = await getDb().select().from(evaluationCycles).where(eq(evaluationCycles.id, cycleId));
  if (!cycle) return null;

  /* افرادی که در این دوره ارزیابی می‌شوند (هدفِ حداقل یک تخصیص) */
  const asgRows = await getDb()
    .select({
      evaluatorId: evaluationAssignments.evaluatorId,
      targetId: evaluationAssignments.targetId,
      type: evaluationAssignments.type,
      order: evaluationAssignments.createdAt,
      evaluatorName: employees.fullName,
    })
    .from(evaluationAssignments)
    .innerJoin(employees, eq(employees.id, evaluationAssignments.evaluatorId))
    .where(eq(evaluationAssignments.cycleId, cycleId));

  const empRows = await getDb()
    .select({
      id: employees.id,
      name: employees.fullName,
      personnelCode: employees.personnelCode,
      position: employees.position,
      orgUnit: orgUnits.name,
    })
    .from(employees)
    .leftJoin(orgUnits, eq(orgUnits.id, employees.orgUnitId));

  const evalRows = await getDb()
    .select({
      id: evaluations.id,
      evaluatorId: evaluations.evaluatorId,
      targetId: evaluations.targetId,
      type: evaluations.type,
      score: evaluations.score,
      scoreLevel: evaluations.scoreLevel,
      scoreMax: evaluations.scoreMax,
      comment: evaluations.comment,
      submittedAt: evaluations.submittedAt,
      externalKey: evaluations.externalKey,
      evaluatorName: employees.fullName,
    })
    .from(evaluations)
    .innerJoin(employees, eq(employees.id, evaluations.evaluatorId))
    .where(and(eq(evaluations.cycleId, cycleId), isNull(evaluations.supersededAt)));

  /* پاسخ‌های تشریحی برای گزارش فردی */
  const answerRows = await getDb()
    .select({
      evaluationId: evaluationAnswers.evaluationId,
      question: questions.text,
      valueText: evaluationAnswers.valueText,
      order: questions.order,
      type: questions.type,
    })
    .from(evaluationAnswers)
    .innerJoin(questions, eq(questions.id, evaluationAnswers.questionId))
    .innerJoin(evaluations, eq(evaluations.id, evaluationAnswers.evaluationId))
    .where(eq(evaluations.cycleId, cycleId));

  const answersByEval = new Map<string, { question: string; value: string }[]>();
  answerRows
    .filter((a) => a.type === 'TEXT' && a.valueText && a.valueText.trim())
    .sort((a, b) => a.order - b.order)
    .forEach((a) => {
      const cur = answersByEval.get(a.evaluationId) || [];
      cur.push({ question: a.question, value: a.valueText as string });
      answersByEval.set(a.evaluationId, cur);
    });

  const decisionRows = await getDb()
    .select()
    .from(calibrationDecisions)
    .where(eq(calibrationDecisions.cycleId, cycleId));

  /* فقط کسانی که در این دوره تخصیص دارند (یا نظری دربارهٔ آن‌ها ثبت شده) */
  const involved = new Set<string>();
  asgRows.forEach((a) => involved.add(a.targetId));
  evalRows.forEach((e) => involved.add(e.targetId));

  const empById = new Map(empRows.map((e) => [e.id, e]));

  const thresholds = (cycle.thresholds as Partial<Thresholds> | null) || {};

  const input: ComputeInput = {
    employees: empRows
      .filter((e) => involved.has(e.id))
      .map((e) => ({
        id: e.id,
        name: e.name,
        personnelCode: e.personnelCode,
        orgUnit: e.orgUnit,
        position: e.position,
      })),
    assignments: asgRows.map((a, i) => ({
      evaluatorId: a.evaluatorId,
      evaluatorName: a.evaluatorName ?? empById.get(a.evaluatorId)?.name ?? '—',
      targetId: a.targetId,
      type: a.type,
      order: new Date(a.order).getTime() + i,
    })),
    evaluations: evalRows.map((e) => ({
      id: e.id,
      evaluatorId: e.evaluatorId,
      evaluatorName: e.evaluatorName ?? '—',
      targetId: e.targetId,
      type: e.type,
      score: e.score,
      scoreLevel: e.scoreLevel,
      scoreMax: e.scoreMax,
      comment: e.comment,
      submittedAt: e.submittedAt,
      externalKey: e.externalKey,
      answers: answersByEval.get(e.id) || [],
    })),
    decisions: decisionRows.map<InDecision>((d) => ({
      employeeId: d.employeeId,
      status: d.status,
      approvedScore: d.approvedScore,
    })),
    thresholds: {
      ...thresholds,
      wMgr: cycle.weightManager,
      wStk: cycle.weightStakeholder,
    },
  };

  return { cycle, result: compute(input) };
}

/** فهرست دوره‌ها برای انتخابگر دوره */
export async function listCycles() {
  return getDb()
    .select({
      id: evaluationCycles.id,
      title: evaluationCycles.title,
      code: evaluationCycles.code,
      status: evaluationCycles.status,
      jalaliYear: evaluationCycles.jalaliYear,
      startDate: evaluationCycles.startDate,
      endDate: evaluationCycles.endDate,
      anonymity: evaluationCycles.anonymity,
    })
    .from(evaluationCycles)
    .orderBy(evaluationCycles.startDate);
}

/** دورهٔ پیش‌فرض: فعال‌ترین دوره، وگرنه تازه‌ترین */
export async function defaultCycleId(): Promise<string | null> {
  const rows = await listCycles();
  if (!rows.length) return null;
  const active = rows.filter((r) => r.status === 'ACTIVE').pop();
  if (active) return active.id;
  return rows[rows.length - 1].id;
}
