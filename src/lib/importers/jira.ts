/* ============================================================================
 *  Import گزارش Jira (مهاجرت نظرهای قدیمی)
 *  پورت parseJiraDoc/findCommentFields از core.js (بخش «۶. خواندن گزارش Jira»)
 *  با node-html-parser به‌جای DOMParser مرورگر.
 *
 *  تفاوت کلیدی با ابزار قدیمی: در نسخهٔ قبلی، «نوع رابطه» (مدیر/ذی‌نفع) از فایل
 *  اکسل ذی‌نفعان به‌دست می‌آمد و در حافظه با رکوردهای Jira ترکیب می‌شد. این‌جا آن
 *  ترکیب در دیتابیس انجام می‌شود: ابتدا باید افراد و روابط از اکسل Import شده
 *  باشند (جدول relationships)، سپس این importer برای هر رکورد Jira، رابطهٔ
 *  ثبت‌شدهٔ همان دو نفر را در دیتابیس پیدا می‌کند تا نوع (MANAGER/STAKEHOLDER) را
 *  به‌جای حدس از روی متن پاسخ، از منبع حقیقت بخواند. فقط خودارزیابی (وقتی فیلد
 *  «فرد ارزیابی‌شونده» در Jira خالی است) بدون نیاز به رابطه تشخیص داده می‌شود.
 * ==========================================================================*/

import { parse as parseHtml } from 'node-html-parser';
import { and, eq, isNull } from 'drizzle-orm';
import { getDb } from '@/db';
import { employees, evaluationCycles, evaluations, importBatches, relationships, type Employee, type RelationTypeValue } from '@/db/schema';
import { ApiError } from '@/lib/api';
import { getFormQuestions, submitEvaluation, type SubmittedAnswer } from '@/lib/evaluations';
import { MATCH_MIN, bestFaFor, normText } from '@/lib/analytics/text';
import { cleanAnswer, scoreOf, type ScaleKey } from '@/lib/analytics/scales';
import { parseJiraDate } from '@/lib/analytics/jalali';

export const JIRA_MAX_BYTES = 10 * 1024 * 1024;

/* --------------------------------------------------- خواندن جدول Jira (HTML) --- */

const FIELD = {
  key: 'issuekey',
  created: 'created',
  reporter: 'reporter',
  stake: 'customfield_14450',
  mgrSelf: 'customfield_14001',
  user: 'customfield_11007',
} as const;

const KNOWN_FIELDS = [
  'issuekey', 'issuetype', 'status', 'priority', 'resolution', 'created', 'updated',
  'duedate', 'assignee', 'reporter', 'progress', 'votes', 'watches',
  'customfield_10000', FIELD.stake, FIELD.mgrSelf, FIELD.user,
];
const COMMENT_HDR = /توضیح|شرح|توضیحات|بازخورد|نظر\s|comment|description|note|feedback/i;

/** ستون متن آزاد («توضیحات») را از سربرگ یا از محتوای جدول حدس می‌زند */
function findCommentFields(rows: Record<string, string>[], labels: Record<string, string>): string[] {
  const cand = Object.keys(labels).filter((f) => !KNOWN_FIELDS.includes(f));
  if (!cand.length) return [];
  const named = cand.filter((f) => COMMENT_HDR.test(labels[f]));
  if (named.length) return named;

  const stat: Record<string, { n: number; len: number }> = {};
  cand.forEach((f) => {
    stat[f] = { n: 0, len: 0 };
  });
  rows.forEach((cell) =>
    cand.forEach((f) => {
      const v = cell[f];
      if (v) {
        stat[f].n++;
        stat[f].len += v.length;
      }
    }),
  );
  return cand
    .filter((f) => stat[f].n >= 2 && stat[f].len / stat[f].n >= 25)
    .sort((a, b) => stat[b].len / stat[b].n - stat[a].len / stat[a].n)
    .slice(0, 2);
}

export interface JiraRawRecord {
  key: string;
  created: string;
  dateLabel: string | null;
  submittedAt: Date | null;
  reporterLat: string;
  targetLat: string;
  rawAnswer: string;
  comment: string;
}

export interface JiraParseResult {
  records: JiraRawRecord[];
  warnings: string[];
  commentLabels: string[];
}

/** جدول آیتم‌های Jira را از HTML خروجی‌گرفته‌شده می‌خواند */
export function parseJiraHtml(html: string): JiraParseResult {
  const doc = parseHtml(html);
  const tables = doc.querySelectorAll('table');
  const table = doc.querySelector('table#issuetable') ?? tables.find((t) => !!t.querySelector('td.issuekey')) ?? null;
  const warnings: string[] = [];
  if (!table) {
    warnings.push('جدول آیتم‌های Jira در فایل پیدا نشد.');
    return { records: [], warnings, commentLabels: [] };
  }

  const labels: Record<string, string> = {};
  table.querySelectorAll('td,th').forEach((c) => {
    const m = (c.getAttribute('class') || '').match(/headerrow-([A-Za-z0-9_]+)/);
    if (m && !labels[m[1]]) labels[m[1]] = normText(c.textContent);
  });

  const raws: Record<string, string>[] = [];
  table.querySelectorAll('tr').forEach((tr) => {
    const tds = tr.querySelectorAll('td');
    if (!tds.length) return;
    const cell: Record<string, string> = {};
    tds.forEach((td) => {
      const cls = (td.getAttribute('class') || '').split(/\s+/)[0];
      if (cls) cell[cls] = normText(td.textContent);
    });
    if (cell[FIELD.key]) raws.push(cell);
  });

  const commentFields = findCommentFields(raws, labels);
  const records: JiraRawRecord[] = raws.map((cell) => {
    const raw = cell[FIELD.stake] || cell[FIELD.mgrSelf] || '';
    const comment = commentFields.map((f) => cell[f]).filter(Boolean).join(' — ');
    const jd = parseJiraDate(cell[FIELD.created]);
    return {
      key: cell[FIELD.key],
      created: cell[FIELD.created] || '',
      dateLabel: jd?.label ?? null,
      submittedAt: jd?.date ?? null,
      reporterLat: cell[FIELD.reporter] || '',
      targetLat: cell[FIELD.user] || '',
      rawAnswer: raw,
      comment,
    };
  });
  if (!records.length) warnings.push('هیچ آیتمی در جدول Jira خوانده نشد.');
  return { records, warnings, commentLabels: commentFields.map((f) => labels[f] || f) };
}

/* -------------------------------------------------------- تطبیق نام‌ها با DB -- */

type EmpLite = Pick<Employee, 'id' | 'fullName' | 'normalizedName' | 'aliases'>;

interface NameIndex {
  byId: Map<string, EmpLite>;
  faList: string[];
  byFaName: Map<string, EmpLite[]>;
}

async function loadNameIndex(): Promise<NameIndex> {
  const rows = await getDb()
    .select({ id: employees.id, fullName: employees.fullName, normalizedName: employees.normalizedName, aliases: employees.aliases })
    .from(employees);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const byFaName = new Map<string, EmpLite[]>();
  const faList: string[] = [];
  for (const r of rows) {
    const names = new Set([r.normalizedName, ...r.aliases.map((a) => normText(a))].filter(Boolean));
    for (const n of names) {
      if (!byFaName.has(n)) {
        faList.push(n);
        byFaName.set(n, [r]);
      } else {
        byFaName.get(n)!.push(r);
      }
    }
  }
  return { byId, faList, byFaName };
}

export interface NameCandidate {
  id: string;
  name: string;
  score: number;
}

type NameMatch =
  | { kind: 'matched'; employee: EmpLite }
  | { kind: 'ambiguous'; candidates: NameCandidate[] }
  | { kind: 'unmatched'; guess: string | null; guessScore: number };

function matchLatinName(latName: string, overrideId: string | undefined, idx: NameIndex): NameMatch {
  if (overrideId) {
    const emp = idx.byId.get(overrideId);
    if (emp) return { kind: 'matched', employee: emp };
  }
  const b = bestFaFor(latName, idx.faList);
  if (b.name && b.score >= MATCH_MIN) {
    const owners = idx.byFaName.get(b.name) || [];
    if (owners.length === 1) return { kind: 'matched', employee: owners[0] };
    return {
      kind: 'ambiguous',
      candidates: owners.map((o) => ({ id: o.id, name: o.fullName, score: Math.round(b.score * 100) / 100 })),
    };
  }
  return { kind: 'unmatched', guess: b.name, guessScore: Math.round(b.score * 100) / 100 };
}

/* -------------------------------------------------------- تبدیل پاسخ به گزینه -- */

function textHas(haystack: string, needle: string): boolean {
  return haystack.indexOf(normText(needle).replace(/‌/g, '')) !== -1;
}

interface OptionLite {
  id: string;
  order: number;
  excluded: boolean;
  percent: number | null;
  matchKeys: string[];
}

interface ScoreResolution {
  optionId: string | null;
  excluded: boolean;
  score: number | null;
}

/** متن پاسخ Jira را به یکی از گزینه‌های سوالِ مبنای نمرهٔ همین دوره تطبیق می‌دهد */
function resolveScoreOption(options: OptionLite[], rawAnswer: string, roleKey: ScaleKey | null): ScoreResolution {
  const t = cleanAnswer(rawAnswer).replace(/‌/g, '');
  const sorted = [...options].sort((a, b) => a.order - b.order);

  if (t) {
    const excludedHit = sorted.find((o) => o.excluded && o.matchKeys.some((k) => textHas(t, k)));
    if (excludedHit) return { optionId: excludedHit.id, excluded: true, score: null };
    const normalHit = sorted.find((o) => !o.excluded && o.matchKeys.some((k) => textHas(t, k)));
    if (normalHit) return { optionId: normalHit.id, excluded: false, score: normalHit.percent };
  }

  // بازگشت به جدول ثابت مقیاس‌ها (scoreOf) وقتی گزینه‌های همین دوره (که ممکن است
  // متن‌شان را ادمین تغییر داده باشد) با کلیدواژه‌ای تطبیق نمی‌خورَد
  const guess = scoreOf(rawAnswer, roleKey);
  if (guess?.excluded) {
    const anyExcluded = sorted.find((o) => o.excluded);
    if (anyExcluded) return { optionId: anyExcluded.id, excluded: true, score: null };
  } else if (guess && guess.pct !== null) {
    const candidates = sorted.filter((o) => !o.excluded && o.percent !== null);
    if (candidates.length) {
      let best = candidates[0];
      for (const c of candidates) {
        if (Math.abs((c.percent as number) - guess.pct) < Math.abs((best.percent as number) - guess.pct)) best = c;
      }
      // نزدیک‌ترین درصدِ گزینهٔ واقعی این دوره را برمی‌گردانیم؛ نه عدد حدسی خام،
      // تا نمرهٔ ذخیره‌شده همیشه دقیقاً برابر درصد یک گزینهٔ واقعی فرم بماند.
      return { optionId: best.id, excluded: false, score: best.percent };
    }
  }
  return { optionId: null, excluded: false, score: null };
}

/* ------------------------------------------------------------- خروجی عمومی --- */

export interface JiraConflict {
  key: string;
  reason: string;
  reporterName?: string;
  targetName?: string;
}

export interface UnmatchedName {
  latin: string;
  guess: string | null;
  guessScore: number;
  candidates: NameCandidate[];
  occurrences: number;
}

export interface JiraRecordPreviewItem {
  key: string;
  dateLabel: string | null;
  evaluatorName: string;
  targetName: string;
  type: RelationTypeValue;
  score: number | null;
  excluded: boolean;
  comment: string;
  alreadyExists: boolean;
}

export interface JiraImportPreview {
  totalRecords: number;
  ready: JiraRecordPreviewItem[];
  withScore: number;
  withoutScore: number;
  unmatchedNames: UnmatchedName[];
  conflicts: JiraConflict[];
  warnings: string[];
}

interface JiraReadyRecord extends JiraRecordPreviewItem {
  evaluatorId: string;
  targetId: string;
  submittedAt: Date | null;
  answers: SubmittedAnswer[];
}

interface JiraPlan {
  totalRecords: number;
  ready: JiraReadyRecord[];
  unmatchedNames: UnmatchedName[];
  conflicts: JiraConflict[];
  warnings: string[];
}

/** هستهٔ مشترک preview/commit: HTML را می‌خواند و برنامهٔ کامل Import را می‌سازد */
async function buildJiraPlan(html: string, cycleId: string, overrides: Record<string, string>): Promise<JiraPlan> {
  const [cycle] = await getDb().select({ id: evaluationCycles.id }).from(evaluationCycles).where(eq(evaluationCycles.id, cycleId));
  if (!cycle) throw new ApiError('دورهٔ ارزیابی مقصد پیدا نشد.', 404);

  const { records, warnings } = parseJiraHtml(html);

  const [nameIdx, relRows, existingEvalRows] = await Promise.all([
    loadNameIndex(),
    getDb().select({ evaluatorId: relationships.evaluatorId, targetId: relationships.targetId, type: relationships.type }).from(relationships),
    getDb()
      .select({ evaluatorId: evaluations.evaluatorId, targetId: evaluations.targetId })
      .from(evaluations)
      .where(and(eq(evaluations.cycleId, cycleId), isNull(evaluations.supersededAt))),
  ]);
  const relTypeByPair = new Map(relRows.map((r) => [`${r.evaluatorId}|${r.targetId}`, r.type]));
  const existingEvalPairs = new Set(existingEvalRows.map((r) => `${r.evaluatorId}|${r.targetId}`));

  /* همهٔ نام‌های لاتین یکتا (ارزیاب یا فرد ارزیابی‌شونده) را یک‌بار تطبیق می‌دهیم */
  const allLatNames = new Set<string>();
  records.forEach((r) => {
    if (r.reporterLat) allLatNames.add(r.reporterLat);
    if (r.targetLat) allLatNames.add(r.targetLat);
  });
  const nameResolution = new Map<string, NameMatch>();
  allLatNames.forEach((lat) => nameResolution.set(lat, matchLatinName(lat, overrides[lat], nameIdx)));

  const occurrences = new Map<string, number>();
  records.forEach((r) => {
    [r.reporterLat, r.targetLat].forEach((n) => {
      if (!n) return;
      occurrences.set(n, (occurrences.get(n) || 0) + 1);
    });
  });
  const unmatchedNames: UnmatchedName[] = [];
  nameResolution.forEach((res, lat) => {
    if (res.kind === 'matched') return;
    unmatchedNames.push({
      latin: lat,
      guess: res.kind === 'unmatched' ? res.guess : null,
      guessScore: res.kind === 'unmatched' ? res.guessScore : 0,
      candidates: res.kind === 'ambiguous' ? res.candidates : [],
      occurrences: occurrences.get(lat) || 0,
    });
  });
  unmatchedNames.sort((a, b) => b.occurrences - a.occurrences);

  const questionCache = new Map<RelationTypeValue, Awaited<ReturnType<typeof getFormQuestions>>>();
  async function questionsFor(type: RelationTypeValue) {
    let qs = questionCache.get(type);
    if (!qs) {
      qs = await getFormQuestions(cycleId, type);
      questionCache.set(type, qs);
    }
    return qs;
  }

  const conflicts: JiraConflict[] = [];
  const ready: JiraReadyRecord[] = [];

  for (const r of records) {
    if (!r.reporterLat) {
      conflicts.push({ key: r.key, reason: 'نام ارزیاب (Reporter) در این رکورد خالی است.' });
      continue;
    }
    const evalRes = nameResolution.get(r.reporterLat)!;
    if (evalRes.kind !== 'matched') {
      conflicts.push({ key: r.key, reason: `ارزیاب «${r.reporterLat}» هنوز به کارمندی تطبیق نخورده است.`, reporterName: r.reporterLat });
      continue;
    }
    const evaluator = evalRes.employee;

    const isSelf = !r.targetLat.trim();
    let target = evaluator;
    let type: RelationTypeValue = 'SELF';
    let roleKey: ScaleKey | null = 'self';

    if (!isSelf) {
      const targetRes = nameResolution.get(r.targetLat)!;
      if (targetRes.kind !== 'matched') {
        conflicts.push({ key: r.key, reason: `فرد ارزیابی‌شونده «${r.targetLat}» هنوز به کارمندی تطبیق نخورده است.`, targetName: r.targetLat });
        continue;
      }
      target = targetRes.employee;
      if (target.id === evaluator.id) {
        type = 'SELF';
        roleKey = 'self';
      } else {
        const relType = relTypeByPair.get(`${evaluator.id}|${target.id}`);
        if (!relType) {
          conflicts.push({
            key: r.key,
            reason: 'رابطهٔ ارزیابی بین این دو نفر در سامانه ثبت نشده است؛ ابتدا از «ورود افراد و روابط از اکسل» رابطه را وارد کنید.',
            reporterName: evaluator.fullName,
            targetName: target.fullName,
          });
          continue;
        }
        type = relType;
        roleKey = type === 'MANAGER' ? 'mgr' : type === 'STAKEHOLDER' ? 'stk' : null;
      }
    }

    const qs = await questionsFor(type);
    const primary = qs.find((q) => q.isPrimaryScore && q.type === 'SCALE');
    const answers: SubmittedAnswer[] = [];
    let score: number | null = null;
    let excluded = false;
    let blocked = false;

    if (primary) {
      const resolvedOpt = resolveScoreOption(primary.options, r.rawAnswer, roleKey);
      if (resolvedOpt.optionId) {
        answers.push({ questionId: primary.id, optionId: resolvedOpt.optionId });
        score = resolvedOpt.score;
        excluded = resolvedOpt.excluded;
      } else if (primary.required) {
        conflicts.push({
          key: r.key,
          reason: r.rawAnswer.trim()
            ? `پاسخ «${r.rawAnswer}» به هیچ گزینه‌ای از فرم این نوع رابطه در این دوره تطبیق نخورد.`
            : 'این رکورد پاسخی برای سوال امتیازدهی ندارد.',
          reporterName: evaluator.fullName,
          targetName: target.fullName,
        });
        blocked = true;
      } else if (r.rawAnswer.trim()) {
        warnings.push(`رکورد ${r.key}: پاسخ «${r.rawAnswer}» شناسایی نشد؛ در صورت ثبت، بدون نمره خواهد بود.`);
      }
    }
    if (blocked) continue;

    const commentQuestion = qs.find((q) => q.type === 'TEXT');
    if (commentQuestion && r.comment.trim()) {
      answers.push({ questionId: commentQuestion.id, valueText: r.comment.trim().slice(0, 4000) });
    }

    if (!r.submittedAt) warnings.push(`رکورد ${r.key}: تاریخ ثبت خوانده نشد؛ تاریخ امروز برای آن ثبت می‌شود.`);

    ready.push({
      key: r.key,
      dateLabel: r.dateLabel,
      submittedAt: r.submittedAt,
      evaluatorId: evaluator.id,
      evaluatorName: evaluator.fullName,
      targetId: target.id,
      targetName: target.fullName,
      type,
      score,
      excluded,
      comment: r.comment,
      answers,
      alreadyExists: existingEvalPairs.has(`${evaluator.id}|${target.id}`),
    });
  }

  return { totalRecords: records.length, ready, unmatchedNames, conflicts, warnings };
}

function toPreview(plan: JiraPlan): JiraImportPreview {
  const items: JiraRecordPreviewItem[] = plan.ready.map((r) => ({
    key: r.key,
    dateLabel: r.dateLabel,
    evaluatorName: r.evaluatorName,
    targetName: r.targetName,
    type: r.type,
    score: r.score,
    excluded: r.excluded,
    comment: r.comment,
    alreadyExists: r.alreadyExists,
  }));
  return {
    totalRecords: plan.totalRecords,
    ready: items,
    withScore: items.filter((i) => i.score !== null).length,
    withoutScore: items.filter((i) => i.score === null).length,
    unmatchedNames: plan.unmatchedNames,
    conflicts: plan.conflicts,
    warnings: plan.warnings,
  };
}

/** مرحلهٔ پیش‌نمایش — بدون هیچ نوشتنی در دیتابیس. overrides = {نام لاتین در Jira: شناسهٔ کارمند} */
export async function previewJiraImport(
  html: string,
  cycleId: string,
  overrides: Record<string, string> = {},
): Promise<JiraImportPreview> {
  if (Buffer.byteLength(html, 'utf8') > JIRA_MAX_BYTES) throw new ApiError('حجم فایل بیش از حد مجاز (۱۰ مگابایت) است.', 413);
  const plan = await buildJiraPlan(html, cycleId, overrides);
  return toPreview(plan);
}

export interface JiraCommitSummary extends JiraImportPreview {
  committed: number;
  duplicates: number;
  failed: number;
  batchId: string;
}

/**
 * مرحلهٔ نهایی — از روی HTML خام دوباره برنامه می‌سازد (نه از پیش‌نمایش کلاینت)
 * و هر رکورد را جداگانه با submitEvaluation ثبت می‌کند تا خطای یک رکورد باقی
 * رکوردها را متوقف نکند. allowResubmit خاموش است؛ رکوردهای تکراری فقط شمرده
 * می‌شوند، نه بازنویسی.
 */
export async function commitJiraImport(
  html: string,
  cycleId: string,
  overrides: Record<string, string>,
  fileName: string,
  actorId: string,
): Promise<JiraCommitSummary> {
  if (Buffer.byteLength(html, 'utf8') > JIRA_MAX_BYTES) throw new ApiError('حجم فایل بیش از حد مجاز (۱۰ مگابایت) است.', 413);
  const plan = await buildJiraPlan(html, cycleId, overrides);

  let committed = 0;
  let duplicates = 0;
  let failed = 0;
  const failureNotes: string[] = [];

  for (const rec of plan.ready) {
    if (rec.alreadyExists) {
      duplicates++;
      continue;
    }
    try {
      await submitEvaluation({
        cycleId,
        evaluatorId: rec.evaluatorId,
        targetId: rec.targetId,
        type: rec.type,
        answers: rec.answers,
        source: 'JIRA_IMPORT',
        externalKey: rec.key,
        submittedAt: rec.submittedAt ?? undefined,
        allowResubmit: false,
      });
      committed++;
    } catch (e) {
      if (e instanceof ApiError && e.code === 'DUPLICATE') {
        duplicates++;
      } else {
        failed++;
        failureNotes.push(`رکورد ${rec.key}: ${e instanceof Error ? e.message : 'خطای نامشخص'}`);
      }
    }
  }

  const preview = toPreview(plan);
  const warnings = [...preview.warnings, ...failureNotes];

  const [batch] = await getDb()
    .insert(importBatches)
    .values({
      kind: 'JIRA',
      fileName,
      status: plan.conflicts.length || failed ? 'PARTIAL' : 'SUCCESS',
      summary: {
        cycleId,
        totalRecords: plan.totalRecords,
        committed,
        duplicates,
        failed,
        withScore: preview.withScore,
        withoutScore: preview.withoutScore,
        unmatchedNames: preview.unmatchedNames,
        conflicts: preview.conflicts,
        warnings,
      },
      createdById: actorId,
    })
    .returning({ id: importBatches.id });

  return { ...preview, warnings, committed, duplicates, failed, batchId: batch.id };
}
