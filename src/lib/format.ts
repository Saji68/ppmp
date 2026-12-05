/** توابع نمایش — در کلاینت و سرور هر دو قابل استفاده */

const FA = '۰۱۲۳۴۵۶۷۸۹';

export function fa(s: string | number | null | undefined): string {
  if (s === null || s === undefined) return '—';
  return String(s).replace(/[0-9]/g, (d) => FA[Number(d)]);
}

/** درصد گرد شده با علامت فارسی */
export function pct(x: number | null | undefined, digits = 0): string {
  if (x === null || x === undefined || !isFinite(x)) return '—';
  return fa(x.toFixed(digits)) + '٪';
}

export function num(x: number | null | undefined, digits?: number): string {
  if (x === null || x === undefined || !isFinite(x)) return '—';
  return fa(digits === undefined ? String(x) : x.toFixed(digits)).replace(/\./g, '٫');
}

const JM = [
  'فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
  'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند',
];

// سرور Cloudflare و مرورگر ارزیاب ممکن است منطقهٔ زمانی متفاوت داشته باشند.
// نمایش تاریخ در هر دو سمت باید بر اساس ساعت تهران یکسان باشد.
const tehranFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Tehran', calendar: 'gregory', numberingSystem: 'latn',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
function tehranParts(date: Date) {
  const p = Object.fromEntries(tehranFormatter.formatToParts(date).map(x => [x.type, x.value]));
  return { year: Number(p.year), month: Number(p.month), day: Number(p.day), hour: p.hour, minute: p.minute };
}

function toJalali(gy: number, gm: number, gd: number): [number, number, number] {
  const gdm = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  let jy = gy <= 1600 ? 0 : 979;
  const gy1 = gy <= 1600 ? gy - 621 : gy - 1600;
  const gy2 = gm > 2 ? gy1 + 1 : gy1;
  let days =
    365 * gy1 + Math.floor((gy2 + 3) / 4) - Math.floor((gy2 + 99) / 100) +
    Math.floor((gy2 + 399) / 400) - 80 + gd + gdm[gm - 1];
  jy += 33 * Math.floor(days / 12053);
  days %= 12053;
  jy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    jy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  const jm = days < 186 ? 1 + Math.floor(days / 31) : 7 + Math.floor((days - 186) / 30);
  const jd = 1 + (days < 186 ? days % 31 : (days - 186) % 30);
  return [jy, jm, jd];
}

/** «۱۲ شهریور ۱۴۰۵» */
export function jDate(d: Date | string | null | undefined): string {
  if (!d) return '—';
  const dt = typeof d === 'string' ? new Date(d) : d;
  if (isNaN(dt.getTime())) return '—';
  const parts = tehranParts(dt);
  const [jy, jm, jd] = toJalali(parts.year, parts.month, parts.day);
  return `${fa(jd)} ${JM[jm - 1]} ${fa(jy)}`;
}

/** «۱۴۰۵/۰۶/۱۲ — ۱۴:۳۲» */
export function jDateTime(d: Date | string | null | undefined): string {
  if (!d) return '—';
  const dt = typeof d === 'string' ? new Date(d) : d;
  if (isNaN(dt.getTime())) return '—';
  const parts = tehranParts(dt);
  const [jy, jm, jd] = toJalali(parts.year, parts.month, parts.day);
  const hh = parts.hour;
  const mm = parts.minute;
  return `${fa(jy)}/${fa(String(jm).padStart(2, '0'))}/${fa(String(jd).padStart(2, '0'))} — ${fa(hh)}:${fa(mm)}`;
}

export function jYear(d: Date | string | null | undefined): number | null {
  if (!d) return null;
  const dt = typeof d === 'string' ? new Date(d) : d;
  if (isNaN(dt.getTime())) return null;
  const parts = tehranParts(dt);
  return toJalali(parts.year, parts.month, parts.day)[0];
}

export const RELATION_LABEL: Record<string, string> = {
  MANAGER: 'مدیر مستقیم',
  STAKEHOLDER: 'ذی‌نفع',
  PEER: 'همکار هم‌رده',
  SELF: 'خودارزیابی',
  OTHER: 'سایر',
};

export const CYCLE_STATUS_LABEL: Record<string, string> = {
  DRAFT: 'پیش‌نویس',
  ACTIVE: 'فعال',
  CLOSED: 'بسته‌شده',
};

export const ASSIGNMENT_STATUS_LABEL: Record<string, string> = {
  PENDING: 'تکمیل نشده',
  COMPLETED: 'تکمیل شده',
  EXEMPT: 'معاف',
};

export const DECISION_LABEL: Record<string, string> = {
  NONE: '— تعیین نشده —',
  APPROVED_MANAGER: 'تایید شده (توسط مدیر)',
  APPROVED_CALIBRATION: 'تایید شده (در جلسه کالیبراسیون)',
  CHANGED: 'تغییر کرده (طبق جلسه کالیبراسیون)',
};

export const SOURCE_LABEL: Record<string, string> = {
  FORM: 'فرم سامانه',
  JIRA_IMPORT: 'مهاجرت از جیرا',
  EXCEL_IMPORT: 'ورود از اکسل',
  MANUAL: 'ثبت دستی',
};

export const TAG_CLASS: Record<string, string> = {
  'نمرهٔ بالای مشکوک': 't-hi',
  'نمرهٔ پایین مشکوک': 't-lo',
  'اختلاف نظر': 't-diff',
  'تناقض متن و نمره': 't-conf',
  طبیعی: 't-ok',
  'داده ناکافی': 't-mute',
  'بدون نظر': 't-mute',
};

export const LEAN_CLASS: Record<string, string> = {
  pos: 'ln-pos',
  neg: 'ln-neg',
  mixed: 'ln-mix',
  neutral: 'ln-neu',
  none: 'ln-neu',
};

export function dotClass(score: number | null): string {
  if (score === null) return 'none';
  if (score >= 90) return 's5';
  if (score >= 75) return 's4';
  if (score >= 50) return 's3';
  if (score >= 30) return 's2';
  return 's1';
}
