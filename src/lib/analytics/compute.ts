/* ============================================================================
 *  موتور تحلیل ارزیابی
 *  پورت از core.js بخش ۷ — با این تفاوت که ورودی به جای فایل اکسل و HTML جیرا،
 *  رکوردهای دیتابیس است. منطق نمره‌دهی، تگ‌گذاری و متن‌های تحلیلی دست‌نخورده
 *  باقی مانده تا خروجی سامانهٔ جدید با نسخهٔ فعلی هم‌خوان باشد.
 * ==========================================================================*/

import { sentiment, type Sentiment } from './sentiment';
import { faDigits } from './text';

export type RelationKind = 'MANAGER' | 'STAKEHOLDER' | 'PEER' | 'SELF' | 'OTHER';

/* ---------------------------------------------------------- آستانه‌ها ----- */

export interface Thresholds {
  /** وزن درصد مدیر و میانگین درصد ذی‌نفعان */
  wMgr: number;
  wStk: number;
  /** «نمرهٔ بالای مشکوک»: نهایی ≥۸۵٪ و کمینه ≥۷۵٪ */
  hiMean: number;
  hiMin: number;
  /** «نمرهٔ پایین»: بالاترین درصد دریافتی ≤۵۰٪ */
  loMaxScore: number;
  gapMgrStk: number;
  stkRange: number;
  totalRange: number;
  minVotes: number;
  leniency: number;
  minGiven: number;
  gapSelf: number;
  /** تناقض: ≥۷۵٪ با متن منفی، یا ≤۴۰٪ با متن مثبت */
  conflictHigh: number;
  conflictLow: number;
}

export const DEFAULT_THRESHOLDS: Thresholds = {
  wMgr: 0.6,
  wStk: 0.4,
  hiMean: 85,
  hiMin: 75,
  loMaxScore: 50,
  gapMgrStk: 30,
  stkRange: 50,
  totalRange: 50,
  minVotes: 2,
  leniency: 8,
  minGiven: 3,
  gapSelf: 30,
  conflictHigh: 75,
  conflictLow: 40,
};

export const TAGS = {
  HIGH: 'نمرهٔ بالای مشکوک',
  LOW: 'نمرهٔ پایین مشکوک',
  DIFF: 'اختلاف نظر',
  CONFLICT: 'تناقض متن و نمره',
  OK: 'طبیعی',
  THIN: 'داده ناکافی',
  NONE: 'بدون نظر',
} as const;

export type TagName = (typeof TAGS)[keyof typeof TAGS];

export const TAG_ORDER: TagName[] = [
  TAGS.HIGH, TAGS.LOW, TAGS.DIFF, TAGS.CONFLICT, TAGS.OK, TAGS.THIN, TAGS.NONE,
];

/* ------------------------------------------------------- ورودی موتور ----- */

export interface InEmployee {
  id: string;
  name: string;
  personnelCode?: string | null;
  orgUnit?: string | null;
  position?: string | null;
  managerName?: string | null;
}

export interface InAssignment {
  evaluatorId: string;
  evaluatorName: string;
  targetId: string;
  type: RelationKind;
  order: number;
}

export interface InEvaluation {
  id: string;
  evaluatorId: string;
  evaluatorName: string;
  targetId: string;
  type: RelationKind;
  score: number | null;
  scoreLevel?: number | null;
  scoreMax?: number | null;
  comment: string | null;
  submittedAt: Date | string;
  externalKey?: string | null;
  /** پاسخ‌های تشریحی به تفکیک سوال، برای گزارش فردی */
  answers?: { question: string; value: string }[];
}

export interface InDecision {
  employeeId: string;
  status: 'NONE' | 'APPROVED_MANAGER' | 'APPROVED_CALIBRATION' | 'CHANGED';
  approvedScore: number | null;
}

export interface ComputeInput {
  employees: InEmployee[];
  assignments: InAssignment[];
  evaluations: InEvaluation[];
  decisions?: InDecision[];
  thresholds?: Partial<Thresholds>;
}

/* ------------------------------------------------------- خروجی موتور ----- */

export interface Cell {
  role: string;
  type: RelationKind;
  name: string;
  evaluatorId: string;
  state: 'none' | 'missing' | 'done';
  score: number | null;
  level: number | null;
  levelMax: number | null;
  comment: string;
  sent: Sentiment | null;
  conflict: boolean;
  count: number;
  dates: string[];
  keys: string[];
  answers: { question: string; value: string }[];
  evaluationId?: string;
}

export interface PersonResult {
  id: string;
  name: string;
  personnelCode?: string | null;
  orgUnit?: string | null;
  position?: string | null;
  cells: Cell[];
  assigned: number;
  done: number;
  missing: number;
  mgrScore: number | null;
  stkScores: number[];
  stkMean: number | null;
  values: number[];
  n: number;
  avg: number | null;
  final: number | null;
  wMgrUsed: number;
  wStkUsed: number;
  min: number | null;
  max: number | null;
  range: number | null;
  self: { score: number | null; comment: string; date: string } | null;
  gapSelf: number | null;
  extras: { reviewer: string; score: number | null; text: string }[];
  withText: number;
  conflicts: number;
  tags: TagName[];
  tag: TagName;
  why: string;
  decision: InDecision | null;
  approved: number | null;
}

export interface ReviewerResult {
  id: string;
  name: string;
  assigned: number;
  done: number;
  missing: number;
  pct: number;
  avg: number | null;
  dev: number | null;
  style: string;
  texts: number;
  self: string;
}

export interface ComputeResult {
  people: PersonResult[];
  peopleByRow: PersonResult[];
  pending: { reviewer: string; reviewerId: string; target: string; targetId: string; role: string }[];
  reviewers: ReviewerResult[];
  stats: {
    pop: number;
    dist: Record<string, number>;
    tagCount: Record<string, number>;
    totalAssigned: number;
    totalDone: number;
    withText: number;
    avgLen: number;
    conflicts: number;
    leanCount: { pos: number; neg: number; mixed: number; neutral: number };
    pct: number;
    comments: number;
    people: number;
    decided: number;
  };
  thresholds: Thresholds;
}

/* ------------------------------------------------------------ کمکی‌ها ---- */

const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
const r2 = (x: number) => Math.round(x * 100) / 100;

/** باندهای عملکردی روی مقیاس درصدی (بازهٔ پایین بسته، بالا باز) */
export const BANDS = [
  { key: 'b5', lo: 90, hi: 100.01, label: 'برجسته', range: '۹۰٪ و بالاتر', hint: 'فراتر از انتظار نقش' },
  { key: 'b4', lo: 75, hi: 90, label: 'بالاتر از انتظار', range: '۷۵ تا ۹۰٪', hint: 'مستمراً بالای سطح انتظار' },
  { key: 'b3', lo: 50, hi: 75, label: 'مطابق انتظار', range: '۵۰ تا ۷۵٪', hint: 'عملکرد مورد انتظار نقش' },
  { key: 'b2', lo: 30, hi: 50, label: 'نیازمند بهبود', range: '۳۰ تا ۵۰٪', hint: 'فاصله تا سطح انتظار' },
  { key: 'b1', lo: 0, hi: 30, label: 'نیازمند اقدام', range: 'زیر ۳۰٪', hint: 'نیازمند برنامهٔ اصلاحی' },
] as const;

export const bandOf = (v: number) =>
  BANDS.find((b) => v >= b.lo && v < b.hi) || BANDS[BANDS.length - 1];

/** درصد فارسی، گرد شده */
export const pc = (x: number | null | undefined) =>
  x === null || x === undefined ? '—' : faDigits(Math.round(x)) + '٪';

const ROLE_LABEL: Record<RelationKind, string> = {
  MANAGER: 'مدیر مستقیم',
  STAKEHOLDER: 'ذی‌نفع',
  PEER: 'همکار هم‌رده',
  SELF: 'خودارزیابی',
  OTHER: 'سایر',
};

export function roleLabel(type: RelationKind, index?: number): string {
  if (type === 'STAKEHOLDER' && index !== undefined) return `ذی‌نفع ${faDigits(index)}`;
  return ROLE_LABEL[type];
}

function approvedOf(p: { final: number | null }, d: InDecision | null): number | null {
  if (!d) return null;
  if (d.status === 'CHANGED')
    return d.approvedScore === null || d.approvedScore === undefined ? null : d.approvedScore;
  if (d.status === 'APPROVED_MANAGER' || d.status === 'APPROVED_CALIBRATION') return p.final;
  return null;
}

/* ------------------------------------------------------------- compute --- */

export function compute(input: ComputeInput): ComputeResult {
  const o: Thresholds = { ...DEFAULT_THRESHOLDS, ...(input.thresholds || {}) };

  const decisionByEmployee = new Map<string, InDecision>();
  (input.decisions || []).forEach((d) => decisionByEmployee.set(d.employeeId, d));

  /* --- ایندکس نظرها: «فرد|ارزیاب» → مجموعهٔ نظرها --- */
  const fb = new Map<
    string,
    {
      scores: number[];
      comments: string[];
      dates: string[];
      keys: string[];
      levels: { level: number | null; max: number | null }[];
      ids: string[];
      answers: { question: string; value: string }[];
      name: string;
      type: RelationKind;
    }
  >();
  const selfMap = new Map<string, { score: number | null; comment: string; date: string }>();

  const dateLabel = (d: Date | string) => {
    const dt = typeof d === 'string' ? new Date(d) : d;
    return isNaN(dt.getTime()) ? '' : dt.toISOString();
  };

  input.evaluations.forEach((r) => {
    if (r.type === 'SELF' || r.evaluatorId === r.targetId) {
      selfMap.set(r.targetId, {
        score: r.score,
        comment: r.comment || '',
        date: dateLabel(r.submittedAt),
      });
      return;
    }
    const k = r.targetId + '|' + r.evaluatorId;
    const cur =
      fb.get(k) ||
      { scores: [], comments: [], dates: [], keys: [], levels: [], ids: [], answers: [], name: r.evaluatorName, type: r.type };
    if (r.score !== null && r.score !== undefined) cur.scores.push(r.score);
    if (r.scoreLevel !== null && r.scoreLevel !== undefined)
      cur.levels.push({ level: r.scoreLevel, max: r.scoreMax ?? null });
    if (r.comment) cur.comments.push(r.comment);
    cur.dates.push(dateLabel(r.submittedAt));
    cur.ids.push(r.id);
    if (r.externalKey) cur.keys.push(r.externalKey);
    if (r.answers) cur.answers.push(...r.answers);
    fb.set(k, cur);
  });

  const allScores: number[] = [];
  fb.forEach((v) => v.scores.forEach((s) => allScores.push(s)));
  const pop = allScores.length ? mean(allScores) : 0;

  /* --- تخصیص‌ها به تفکیک فرد --- */
  const asgByTarget = new Map<string, InAssignment[]>();
  input.assignments.forEach((a) => {
    const cur = asgByTarget.get(a.targetId) || [];
    cur.push(a);
    asgByTarget.set(a.targetId, cur);
  });

  const pending: ComputeResult['pending'] = [];

  const people: PersonResult[] = input.employees.map((emp) => {
    const list = (asgByTarget.get(emp.id) || []).slice().sort((a, b) => {
      const w = (t: RelationKind) => (t === 'MANAGER' ? 0 : t === 'STAKEHOLDER' ? 1 : 2);
      return w(a.type) - w(b.type) || a.order - b.order;
    });

    let stkIndex = 0;
    const cells: Cell[] = list.map((a) => {
      const role = a.type === 'STAKEHOLDER' ? roleLabel('STAKEHOLDER', ++stkIndex) : roleLabel(a.type);
      const got = fb.get(emp.id + '|' + a.evaluatorId);
      if (!got) {
        pending.push({
          reviewer: a.evaluatorName,
          reviewerId: a.evaluatorId,
          target: emp.name,
          targetId: emp.id,
          role,
        });
        return {
          role, type: a.type, name: a.evaluatorName, evaluatorId: a.evaluatorId,
          state: 'missing', score: null, level: null, levelMax: null, comment: '',
          sent: null, conflict: false, count: 0, dates: [], keys: [], answers: [],
        };
      }
      const comment = got.comments.join(' — ');
      const sent = comment ? sentiment(comment) : null;
      const sc = got.scores.length ? r2(mean(got.scores)) : null;
      const conflict = !!(
        sent &&
        sc !== null &&
        ((sc >= o.conflictHigh && sent.lean === 'neg') || (sc <= o.conflictLow && sent.lean === 'pos'))
      );
      const lv = got.levels.length === 1 ? got.levels[0] : null;
      return {
        role, type: a.type, name: a.evaluatorName, evaluatorId: a.evaluatorId,
        state: 'done', score: sc, level: lv ? lv.level : null, levelMax: lv ? lv.max : null,
        comment, sent, conflict, count: got.ids.length, dates: got.dates, keys: got.keys,
        answers: got.answers, evaluationId: got.ids[0],
      };
    });

    const assigned = cells.filter((c) => c.state !== 'none').length;
    const done = cells.filter((c) => c.state === 'done').length;
    const mgrCells = cells.filter((c) => c.type === 'MANAGER');
    const stkCells = cells.filter((c) => c.type !== 'MANAGER');

    const mgrDone = mgrCells.filter((c) => c.state === 'done' && c.score !== null);
    const mgrScore = mgrDone.length ? r2(mean(mgrDone.map((c) => c.score as number))) : null;
    const stkScores = stkCells
      .filter((c) => c.state === 'done' && c.score !== null)
      .map((c) => c.score as number);

    const vals = (mgrScore !== null ? [mgrScore] : []).concat(stkScores);
    const n = vals.length;
    const avg = n ? r2(mean(vals)) : null;

    /* نمرهٔ نهایی = میانگین وزنی مدیر و میانگین ذی‌نفعان؛
       اگر یکی از دو طرف نظری نداده باشد، وزن طرف دیگر ۱ می‌شود. */
    const stkAvg = stkScores.length ? mean(stkScores) : null;
    let final: number | null = null;
    let wMgrUsed = 0;
    let wStkUsed = 0;
    if (mgrScore !== null && stkAvg !== null) {
      wMgrUsed = o.wMgr;
      wStkUsed = o.wStk;
      final = r2(o.wMgr * mgrScore + o.wStk * stkAvg);
    } else if (mgrScore !== null) {
      wMgrUsed = 1;
      final = r2(mgrScore);
    } else if (stkAvg !== null) {
      wStkUsed = 1;
      final = r2(stkAvg);
    }

    const min = n ? Math.min(...vals) : null;
    const max = n ? Math.max(...vals) : null;
    const range = n ? r2((max as number) - (min as number)) : null;
    const self = selfMap.get(emp.id) || null;
    const gapSelf = self && self.score !== null && final !== null ? r2(self.score - final) : null;

    /* نظرهای خارج از فهرست تخصیص‌ها */
    const known = new Set(list.map((a) => a.evaluatorId));
    const extras: PersonResult['extras'] = [];
    fb.forEach((v, k) => {
      const [t, rev] = k.split('|');
      if (t === emp.id && !known.has(rev)) {
        extras.push({
          reviewer: v.name,
          score: v.scores.length ? r2(mean(v.scores)) : null,
          text: v.comments.join(' ؛ '),
        });
      }
    });

    /* --- تگ‌گذاری (منطق نسخهٔ فعلی، دست‌نخورده) --- */
    const tags: TagName[] = [];
    const why: string[] = [];
    if (n === 0) {
      tags.push(TAGS.NONE);
      why.push(
        assigned
          ? `هیچ‌کدام از ${faDigits(assigned)} ارزیاب تعیین‌شده نظری ثبت نکرده‌اند.`
          : 'برای این همکار ارزیابی تعیین نشده است.',
      );
    } else if (n < o.minVotes) {
      tags.push(TAGS.THIN);
      why.push(`فقط یک نظر ثبت شده (${pc(vals[0])}) و با یک داده نمی‌توان الگوی مشکوک را تشخیص داد.`);
    } else {
      const stkMean = stkScores.length ? mean(stkScores) : null;
      const gapMS = mgrScore !== null && stkMean !== null ? Math.abs(mgrScore - stkMean) : 0;
      const stkRange = stkScores.length > 1 ? Math.max(...stkScores) - Math.min(...stkScores) : 0;

      if ((final as number) >= o.hiMean && (min as number) >= o.hiMin) {
        tags.push(TAGS.HIGH);
        why.push(
          `هر ${faDigits(n)} ارزیاب دست‌کم ${pc(min)} داده‌اند و نمرهٔ نهایی او ${pc(final)} شده، در حالی که میانگین کل سازمان ${pc(pop)} است.`,
        );
        why.push(
          'اتفاق‌نظر کامل روی بالاترین گزینه‌ها، بدون هیچ گزینهٔ میانی، الگوی رایج «نمره‌دهی تعارفی» است و بهتر است با شواهد عملکردی راستی‌آزمایی شود.',
        );
      }
      if ((max as number) <= o.loMaxScore) {
        tags.push(TAGS.LOW);
        why.push(
          `هر ${faDigits(n)} ارزیاب یکی از دو گزینهٔ پایینِ فرم خود را انتخاب کرده‌اند (بالاترین نمرهٔ دریافتی ${pc(max)}) و نمرهٔ نهایی او ${pc(final)} است.`,
        );
        why.push(
          'وقتی همهٔ ارزیاب‌ها هم‌زمان پایین می‌دهند، یا مسئلهٔ واقعی عملکردی وجود دارد یا انتظارات نقش از ابتدا شفاف نبوده؛ هر دو حالت نیاز به گفت‌وگوی جداگانه دارد.',
        );
      }
      if ((range as number) >= o.totalRange || gapMS >= o.gapMgrStk || stkRange >= o.stkRange) {
        tags.push(TAGS.DIFF);
        const parts: string[] = [];
        if (gapMS >= o.gapMgrStk)
          parts.push(
            `نمرهٔ مدیر مستقیم (${pc(mgrScore)}) با میانگین ذی‌نفعان (${pc(stkMean)}) حدود ${faDigits(Math.round(gapMS))} واحد درصد فاصله دارد`,
          );
        if (stkRange >= o.stkRange)
          parts.push(
            `ذی‌نفعان خودشان از ${pc(Math.min(...stkScores))} تا ${pc(Math.max(...stkScores))} پراکنده‌اند`,
          );
        if (!parts.length) parts.push(`نمره‌ها از ${pc(min)} تا ${pc(max)} پخش شده‌اند`);
        why.push(parts.join(' و ') + '.');
        why.push(
          'این واگرایی معمولاً یعنی عملکرد او در تعامل‌های مختلف یکسان تجربه نشده؛ پیش از جمع‌بندی نمره لازم است دلیل اختلاف از خود ارزیاب‌ها پرسیده شود.',
        );
      }
      if (!tags.length) {
        tags.push(TAGS.OK);
        why.push(
          `نمرهٔ نهایی ${pc(final)} با دامنهٔ ${faDigits(Math.round(range as number))} واحد درصد در محدودهٔ طبیعی سازمان قرار دارد و ارزیاب‌ها تصویر هم‌راستایی از او داده‌اند.`,
        );
      }
    }

    const withText = cells.filter((c) => c.state === 'done' && c.comment);
    const conflicts = withText.filter((c) => c.conflict);
    if (conflicts.length) {
      tags.push(TAGS.CONFLICT);
      const one = conflicts[0];
      why.push(
        `${conflicts.length > 1 ? faDigits(conflicts.length) + ' ارزیاب' : one.name} نمره و متن ناهم‌خوان داده‌اند — برای نمونه نمرهٔ ${pc(one.score)} در کنار توضیحی با بار ${one.sent?.lean === 'neg' ? 'منفی' : 'مثبت'} («${(one.sent?.hits || []).slice(0, 3).map((h) => h.w).join('، ')}»).`,
      );
      why.push(
        'این ناهم‌خوانی معمولاً یعنی ارزیاب حرف واقعی‌اش را در متن نوشته ولی در گزینه محافظه‌کاری کرده؛ متن را مبنا بگیرید، نه گزینه را.',
      );
    }
    if (gapSelf !== null && Math.abs(gapSelf) >= o.gapSelf && self) {
      why.push(
        `ضمناً خودارزیابی او (${pc(self.score)}) حدود ${faDigits(Math.round(Math.abs(gapSelf)))} واحد درصد ${gapSelf > 0 ? 'بالاتر از' : 'پایین‌تر از'} نمرهٔ نهایی اوست.`,
      );
    }
    if (n && done < assigned) {
      why.push(
        `توجه: از ${faDigits(assigned)} ارزیاب تعیین‌شده تنها ${faDigits(done)} نفر نظر داده‌اند، پس تحلیل بر دادهٔ ناقص استوار است.`,
      );
    }

    const decision = decisionByEmployee.get(emp.id) || null;
    const base: PersonResult = {
      id: emp.id,
      name: emp.name,
      personnelCode: emp.personnelCode ?? null,
      orgUnit: emp.orgUnit ?? null,
      position: emp.position ?? null,
      cells,
      assigned,
      done,
      missing: assigned - done,
      mgrScore,
      stkScores,
      stkMean: stkScores.length ? r2(mean(stkScores)) : null,
      values: vals,
      n,
      avg,
      final,
      wMgrUsed,
      wStkUsed,
      min,
      max,
      range,
      self,
      gapSelf,
      extras,
      withText: withText.length,
      conflicts: conflicts.length,
      tags,
      tag: tags[0] || TAGS.NONE,
      why: why.join(' '),
      decision,
      approved: null,
    };
    base.approved = approvedOf(base, decision);
    return base;
  });

  /* --- ارزیاب‌ها --- */
  const assignMap = new Map<string, { name: string; targets: string[] }>();
  input.assignments.forEach((a) => {
    const cur = assignMap.get(a.evaluatorId) || { name: a.evaluatorName, targets: [] };
    cur.targets.push(a.targetId);
    assignMap.set(a.evaluatorId, cur);
  });
  const employeeSet = new Set(input.employees.map((e) => e.id));

  const reviewers: ReviewerResult[] = Array.from(assignMap.entries())
    .map(([revId, info]) => {
      const given: number[] = [];
      const doneT: string[] = [];
      let texts = 0;
      info.targets.forEach((t) => {
        const g = fb.get(t + '|' + revId);
        if (g) {
          doneT.push(t);
          g.scores.forEach((s) => given.push(s));
          if (g.comments.length) texts++;
        }
      });
      const avg = given.length ? r2(mean(given)) : null;
      const dev = avg !== null ? r2(avg - pop) : null;
      let style = '—';
      if (avg !== null && dev !== null) {
        style =
          given.length >= o.minGiven
            ? dev >= o.leniency
              ? 'سهل‌گیر'
              : dev <= -o.leniency
                ? 'سخت‌گیر'
                : 'متعادل'
            : 'نمونهٔ کم';
      }
      return {
        id: revId,
        name: info.name,
        assigned: info.targets.length,
        done: doneT.length,
        missing: info.targets.length - doneT.length,
        pct: info.targets.length ? doneT.length / info.targets.length : 0,
        avg,
        dev,
        style,
        texts,
        self: selfMap.has(revId) ? 'انجام شده' : employeeSet.has(revId) ? 'ثبت نشده' : 'لازم نیست',
      };
    })
    .sort((a, b) => b.missing - a.missing || b.assigned - a.assigned);

  /* --- آمار کلی --- */
  let cWith = 0;
  let cLen = 0;
  let cConflict = 0;
  const leanCount = { pos: 0, neg: 0, mixed: 0, neutral: 0 };
  people.forEach((p) =>
    p.cells.forEach((c) => {
      if (c.state !== 'done') return;
      if (c.comment) {
        cWith++;
        cLen += c.comment.length;
        const key = c.sent?.lean === 'none' || !c.sent ? 'neutral' : c.sent.lean;
        leanCount[key as keyof typeof leanCount]++;
      }
      if (c.conflict) cConflict++;
    }),
  );

  const dist: Record<string, number> = {};
  BANDS.forEach((b) => {
    dist[b.key] = 0;
  });
  allScores.forEach((s) => {
    dist[bandOf(s).key]++;
  });

  const tagCount: Record<string, number> = {};
  TAG_ORDER.forEach((t) => {
    tagCount[t] = 0;
  });
  people.forEach((p) => p.tags.forEach((t) => tagCount[t]++));

  const totalAssigned = people.reduce((s, p) => s + p.assigned, 0);
  const totalDone = people.reduce((s, p) => s + p.done, 0);

  return {
    people: people
      .slice()
      .sort(
        (a, b) =>
          TAG_ORDER.indexOf(a.tag) - TAG_ORDER.indexOf(b.tag) || (b.final ?? -1) - (a.final ?? -1),
      ),
    peopleByRow: people,
    pending,
    reviewers,
    stats: {
      pop: r2(pop),
      dist,
      tagCount,
      totalAssigned,
      totalDone,
      withText: cWith,
      avgLen: cWith ? Math.round(cLen / cWith) : 0,
      conflicts: cConflict,
      leanCount,
      pct: totalAssigned ? totalDone / totalAssigned : 0,
      comments: allScores.length,
      people: people.length,
      decided: people.filter((p) => p.approved !== null).length,
    },
    thresholds: o,
  };
}
