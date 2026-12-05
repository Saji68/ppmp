/* ============================================================================
 *  مقیاس‌های امتیازدهی سازمانی (نسخهٔ فعلی فرم‌ها)
 *
 *  هر فرم مقیاس خودش را دارد و طول مقیاس‌ها برابر نیست، پس نمی‌توان سطح‌ها را
 *  مستقیم با هم جمع کرد. برای هر گزینه، درصدِ آن گزینه صریحاً تعیین شده است
 *  (طبق جدول ابلاغی سازمان) و ترکیب وزنی روی همین درصدها انجام می‌شود.
 *
 *  در سامانهٔ جدید این جدول فقط «دادهٔ اولیهٔ Seed» و «نقشهٔ تطبیق هنگام Import
 *  از Jira» است؛ سوال‌ها و گزینه‌ها در دیتابیس نگهداری می‌شوند و ادمین می‌تواند
 *  آن‌ها را تغییر دهد یا سوال تازه اضافه کند.
 * ==========================================================================*/

import { normText } from './text';

export type ScaleKey = 'mgr' | 'stk' | 'self';

export interface ScaleLevel {
  level: number;
  pct: number;
  text: string;
  keys: string[];
}

export interface Scale {
  label: string;
  max: number;
  levels: ScaleLevel[];
  excluded: string[];
  direct?: [number, string[]][];
}

export const SCALES: Record<ScaleKey, Scale> = {
  mgr: {
    label: 'مدیر مستقیم',
    max: 5,
    levels: [
      {
        level: 5, pct: 100, text: 'فراتر از انتظارات عملکرد',
        keys: ['فراتر از انتظارات عملکرد', 'فراتر از برنامه عملکرد'],
      },
      {
        level: 4, pct: 80,
        text: 'کار محوله را نه تنها مطلوب انجام داده بلکه به اهداف برنامه عملکرد نیز دست یافته است',
        keys: ['نه تنها مطلوب', 'به اهداف برنامه عملکرد'],
      },
      {
        level: 3, pct: 60, text: 'کار محوله را به صورت مطلوب انجام داده است',
        keys: ['کار محوله را به صورت مطلوب', 'کار محوله را مطلوب انجام داده'],
      },
      { level: 2, pct: 40, text: 'نیاز به ارتقا در انجام کار محوله', keys: ['نیاز به ارتقا'] },
      { level: 1, pct: 20, text: 'عملکرد ضعیف', keys: ['عملکرد ضعیف'] },
    ],
    /* گزینهٔ «ستارهٔ مدیریت دارایی» را کمیته می‌دهد، نه مدیر مستقیم،
       و اصلاً وارد محاسبه نمی‌شود. */
    excluded: ['ستاره مدیریت دارایی', 'توسط کمیته'],
  },
  stk: {
    label: 'ذی‌نفع',
    max: 4,
    levels: [
      { level: 4, pct: 100, text: 'بیش از انتظارات عمل کرده است', keys: ['بیش از انتظارات'] },
      { level: 3, pct: 75, text: 'انتظارات را کامل و مطلوب انجام داده است', keys: ['انتظارات را کامل و مطلوب'] },
      { level: 2, pct: 50, text: 'انتظارات تا حد خوبی انجام شده است', keys: ['تا حد خوبی'] },
      { level: 1, pct: 25, text: 'انتظارات برآورده نشده است', keys: ['برآورده نشده'] },
    ],
    excluded: [],
  },
  self: {
    label: 'خودارزیابی',
    max: 6,
    levels: [
      {
        level: 6, pct: 100, text: 'عملکرد فراتر از اهداف و مسئولیت‌ها مطابق برنامه عملکرد',
        keys: ['عملکرد فراتر از اهداف'],
      },
      {
        level: 5, pct: 80, text: 'علاوه بر عملکرد مطلوب، رسیدن به تمامی اهداف برنامه عملکرد',
        keys: ['علاوه بر عملکرد مطلوب', 'رسیدن به تمامی اهداف'],
      },
      {
        level: 4, pct: 60, text: 'عملکرد مطلوب در انجام مسئولیت‌ها مطابق برنامه عملکرد',
        keys: ['عملکرد مطلوب در انجام مسئولیت'],
      },
      { level: 3, pct: 40, text: 'عملکرد متوسط در انجام مسئولیت‌ها مطابق برنامه عملکرد', keys: ['عملکرد متوسط'] },
      {
        level: 2, pct: 20, text: 'نیاز زیاد به اصلاح عملکرد در انجام مسئولیت‌ها مطابق برنامه عملکرد',
        keys: ['نیاز زیاد به اصلاح', 'نیاز به ارتقا'],
      },
      { level: 1, pct: 0, text: 'عملکرد ضعیف در انجام مسئولیت‌ها مطابق برنامه عملکرد', keys: ['عملکرد ضعیف'] },
    ],
    excluded: [],
    /* نسخهٔ قدیمی فرم خودارزیابی مستقیم درصد می‌پرسید */
    direct: [
      [95, ['۹۰٪ - ۱۰۰٪', '90% - 100%']],
      [85, ['۸۰٪ - ۹۰٪', '80% - 90%']],
      [75, ['۷۰٪ - ۸۰٪', '70% - 80%']],
      [65, ['۶۰٪ - ۷۰٪', '60% - 70%']],
    ],
  },
};

export const SCALE_KEYS: ScaleKey[] = ['mgr', 'stk', 'self'];

const ROLE_PREFIX = /^\s*(ذی\s?نفعان|ذینفعان|مدیران)\s*[-–—]\s*/;

export function cleanAnswer(t: string | null | undefined): string {
  return normText(t).replace(ROLE_PREFIX, '').trim();
}

export function answerRole(t: string | null | undefined): 'مدیر' | 'ذی‌نفع' | null {
  const n = normText(t);
  if (/^\s*(ذی\s?نفعان|ذینفعان)/.test(n)) return 'ذی‌نفع';
  if (/^\s*مدیران/.test(n)) return 'مدیر';
  return null;
}

/** کلید مقیاس از روی پیشوند پاسخ یا ستون فرم */
export function roleKeyOf(rawAnswer: string, rawField?: string): ScaleKey | null {
  const n = normText(rawAnswer);
  if (/^\s*(ذی\s?نفعان|ذینفعان)/.test(n)) return 'stk';
  if (/^\s*مدیران/.test(n)) return 'mgr';
  return rawField === 'self' ? 'self' : null;
}

const has = (t: string, k: string) => t.indexOf(normText(k).replace(/‌/g, '')) !== -1;

export interface ScoreResult {
  role: ScaleKey;
  level: number | null;
  max: number;
  pct: number | null;
  excluded?: boolean;
  direct?: boolean;
}

/** پاسخ متنی را به {level, max, pct} تبدیل می‌کند */
export function scoreOf(answer: string, roleHint?: ScaleKey | null): ScoreResult | null {
  const t = cleanAnswer(answer).replace(/‌/g, '');
  if (!t) return null;
  const order: ScaleKey[] = roleHint && SCALES[roleHint] ? [roleHint] : SCALE_KEYS;
  for (const key of order) {
    const sc = SCALES[key];
    if (sc.excluded.some((k) => has(t, k)))
      return { role: key, excluded: true, level: null, max: sc.max, pct: null };
    if (sc.direct) {
      for (const [p, keys] of sc.direct) {
        if (keys.some((k) => has(t, k)))
          return { role: key, level: null, max: sc.max, pct: p, direct: true };
      }
    }
    for (const L of sc.levels) {
      if (L.keys.some((k) => has(t, k)))
        return { role: key, level: L.level, max: sc.max, pct: L.pct };
    }
  }
  return null;
}

export function pctOf(answer: string, roleHint?: ScaleKey | null): number | null {
  const s = scoreOf(answer, roleHint);
  return s && !s.excluded ? s.pct : null;
}

const PCT_LABEL: [number, string][] = [
  [90, 'بسیار فراتر از انتظار'],
  [75, 'بالاتر از انتظار'],
  [50, 'مطابق انتظار'],
  [30, 'نیازمند بهبود'],
  [0, 'ضعیف'],
];

export const scoreLabel = (p: number) =>
  (PCT_LABEL.find(([lo]) => p >= lo) || PCT_LABEL[PCT_LABEL.length - 1])[1];
