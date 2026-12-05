import Link from 'next/link';
import { notFound } from 'next/navigation';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import {
  cycleParticipants,
  employees,
  evaluationAssignments,
  evaluationCycles,
  evaluationLinks,
  orgUnits,
  questionOptions,
  questions,
} from '@/db/schema';
import { CYCLE_STATUS_LABEL, jDate } from '@/lib/format';
import { toJalaliDate } from '@/lib/analytics/jalali';
import { env } from '@/lib/env';
import { linkBaseUrl } from '@/lib/appSettings';
import CycleSettingsForm, { type CycleSettingsData } from '@/components/admin/cycles/CycleSettingsForm';
import QuestionEditor, { type QuestionData } from '@/components/admin/cycles/QuestionEditor';
import ParticipantsEditor, { type ParticipantRow } from '@/components/admin/cycles/ParticipantsEditor';
import AssignmentsPanel, { type AssignmentTypeSummary } from '@/components/admin/cycles/AssignmentsPanel';
import LinksPanel, { type LinkRow } from '@/components/admin/cycles/LinksPanel';

export const dynamic = 'force-dynamic';

const TABS: { key: string; label: string }[] = [
  { key: 'settings', label: 'تنظیمات' },
  { key: 'questions', label: 'سوال‌های فرم' },
  { key: 'participants', label: 'شرکت‌کنندگان' },
  { key: 'assignments', label: 'تخصیص‌ها' },
  { key: 'links', label: 'لینک‌های ارزیابی' },
];
const STATUS_TAG: Record<string, string> = { DRAFT: 't-mute', ACTIVE: 't-ok', CLOSED: 't-brand' };
const RELATION_ORDER = ['MANAGER', 'STAKEHOLDER', 'PEER', 'SELF', 'OTHER'] as const;

/** کارگاه یک دوره: تنظیمات، سوال‌های فرم، شرکت‌کنندگان، تخصیص‌ها و لینک‌های ارزیابی */
export default async function CycleWorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { id } = await params;
  const { tab: tabRaw } = await searchParams;
  const tab = TABS.some((t) => t.key === tabRaw) ? (tabRaw as string) : 'settings';

  const [cycle] = await getDb().select().from(evaluationCycles).where(eq(evaluationCycles.id, id));
  if (!cycle) notFound();

  let settingsData: CycleSettingsData | null = null;
  let questionData: QuestionData[] | null = null;
  let participantRows: ParticipantRow[] | null = null;
  let assignmentSummary: AssignmentTypeSummary[] | null = null;
  let linkRows: LinkRow[] | null = null;
  let hasEvaluators = false;

  if (tab === 'settings') {
    settingsData = {
      id: cycle.id,
      title: cycle.title,
      code: cycle.code,
      description: cycle.description ?? '',
      jalaliYear: cycle.jalaliYear,
      startDate: toJalaliDate(cycle.startDate)?.short ?? '',
      endDate: toJalaliDate(cycle.endDate)?.short ?? '',
      deadline: cycle.deadline ? (toJalaliDate(cycle.deadline)?.short ?? '') : '',
      status: cycle.status,
      anonymity: cycle.anonymity,
      allowDuplicate: cycle.allowDuplicate,
      allowSelfEvaluation: cycle.allowSelfEvaluation,
      publicLinkEnabled: cycle.publicLinkEnabled,
      weightManager: cycle.weightManager,
      weightStakeholder: cycle.weightStakeholder,
      thresholds: (cycle.thresholds as CycleSettingsData['thresholds']) ?? null,
    };
  }

  if (tab === 'questions') {
    const qs = await getDb().select().from(questions).where(eq(questions.cycleId, id)).orderBy(questions.order);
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
    questionData = qs.map((q) => ({
      id: q.id,
      appliesTo: q.appliesTo,
      order: q.order,
      text: q.text,
      helpText: q.helpText,
      type: q.type,
      required: q.required,
      isPrimaryScore: q.isPrimaryScore,
      minValue: q.minValue,
      maxValue: q.maxValue,
      options: (byQuestion.get(q.id) || []).map((o) => ({
        id: o.id,
        order: o.order,
        label: o.label,
        percent: o.percent,
        level: o.level,
        excluded: o.excluded,
      })),
    }));
  }

  if (tab === 'participants') {
    participantRows = await getDb()
      .select({
        employeeId: employees.id,
        fullName: employees.fullName,
        position: employees.position,
        orgUnit: orgUnits.name,
        evaluatedInCycle: cycleParticipants.evaluatedInCycle,
        evaluatorInCycle: cycleParticipants.evaluatorInCycle,
      })
      .from(cycleParticipants)
      .innerJoin(employees, eq(employees.id, cycleParticipants.employeeId))
      .leftJoin(orgUnits, eq(orgUnits.id, employees.orgUnitId))
      .where(eq(cycleParticipants.cycleId, id))
      .orderBy(employees.fullName);
  }

  if (tab === 'assignments') {
    const rows = await getDb()
      .select({
        type: evaluationAssignments.type,
        total: sql<number>`count(*)::int`,
        completed: sql<number>`count(*) filter (where ${evaluationAssignments.status} = 'COMPLETED')::int`,
      })
      .from(evaluationAssignments)
      .where(eq(evaluationAssignments.cycleId, id))
      .groupBy(evaluationAssignments.type);
    const byType = new Map(rows.map((r) => [r.type, r]));
    assignmentSummary = RELATION_ORDER.map((t) => ({
      type: t,
      total: byType.get(t)?.total ?? 0,
      completed: byType.get(t)?.completed ?? 0,
    })).filter((r) => r.total > 0);
  }

  if (tab === 'links') {
    const rows = await getDb()
      .select({
        id: evaluationLinks.id,
        type: evaluationLinks.type,
        token: evaluationLinks.token,
        label: evaluationLinks.label,
        evaluatorName: employees.fullName,
        active: evaluationLinks.active,
        usedCount: evaluationLinks.usedCount,
      })
      .from(evaluationLinks)
      .leftJoin(employees, eq(employees.id, evaluationLinks.evaluatorId))
      .where(eq(evaluationLinks.cycleId, id))
      .orderBy(evaluationLinks.createdAt);
    linkRows = rows.map((r) => ({ ...r, evaluatorName: r.evaluatorName ?? null }));

    const [evaluatorRow] = await getDb()
      .select({ id: cycleParticipants.id })
      .from(cycleParticipants)
      .where(and(eq(cycleParticipants.cycleId, id), eq(cycleParticipants.evaluatorInCycle, true)))
      .limit(1);
    hasEvaluators = !!evaluatorRow;
  }

  return (
    <div className="content">
      <div className="pagehead">
        <div>
          <div className="row" style={{ marginBottom: 6 }}>
            <Link href="/admin/cycles" className="btn ghost sm">
              ← بازگشت به دوره‌ها
            </Link>
          </div>
          <h1>{cycle.title}</h1>
          <p className="sub">
            کد: <code>{cycle.code}</code> — {jDate(cycle.startDate)} تا {jDate(cycle.endDate)}
          </p>
        </div>
        <div className="acts">
          <span className={`tag ${STATUS_TAG[cycle.status] || 't-mute'}`}>{CYCLE_STATUS_LABEL[cycle.status]}</span>
        </div>
      </div>

      <nav className="tabs" role="tablist">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/admin/cycles/${id}?tab=${t.key}`}
            className="tab"
            aria-current={tab === t.key ? 'page' : undefined}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      <div className="tabpanel">
        {tab === 'settings' && settingsData ? <CycleSettingsForm cycle={settingsData} /> : null}
        {tab === 'questions' && questionData ? <QuestionEditor cycleId={id} questions={questionData} /> : null}
        {tab === 'participants' && participantRows ? (
          <ParticipantsEditor cycleId={id} participants={participantRows} />
        ) : null}
        {tab === 'assignments' && assignmentSummary ? (
          <AssignmentsPanel cycleId={id} summary={assignmentSummary} />
        ) : null}
        {tab === 'links' && linkRows ? (
          <LinksPanel cycleId={id} baseUrl={await linkBaseUrl()} links={linkRows} hasEvaluators={hasEvaluators} />
        ) : null}
      </div>
    </div>
  );
}
