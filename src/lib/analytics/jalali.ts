/* ============================================================================
 *  تبدیل تاریخ میلادی ↔ شمسی و خواندن تاریخ خروجی Jira
 *  پورت از core.js بخش ۳
 * ==========================================================================*/

import { faDigits } from './text';

export const JMONTHS = [
  'فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
  'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند',
];

const MONTHS_EN: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

export function toJalali(gy: number, gm: number, gd: number): [number, number, number] {
  const g_d_m = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  let jy = gy <= 1600 ? 0 : 979;
  const gy1 = gy <= 1600 ? gy - 621 : gy - 1600;
  const gy2 = gm > 2 ? gy1 + 1 : gy1;
  let days =
    365 * gy1 +
    Math.floor((gy2 + 3) / 4) -
    Math.floor((gy2 + 99) / 100) +
    Math.floor((gy2 + 399) / 400) -
    80 +
    gd +
    g_d_m[gm - 1];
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

export function toGregorian(jy: number, jm: number, jd: number): [number, number, number] {
  let gy = jy <= 979 ? 621 : 1600;
  const jy1 = jy <= 979 ? jy : jy - 979;
  let days =
    365 * jy1 +
    Math.floor(jy1 / 33) * 8 +
    Math.floor(((jy1 % 33) + 3) / 4) +
    78 +
    jd +
    (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
  gy += 400 * Math.floor(days / 146097);
  days %= 146097;
  if (days > 36524) {
    gy += 100 * Math.floor(--days / 36524);
    days %= 36524;
    if (days >= 365) days++;
  }
  gy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    gy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  let gd = days + 1;
  const sal_a = [
    0, 31,
    (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0 ? 29 : 28,
    31, 30, 31, 30, 31, 31, 30, 31, 30, 31,
  ];
  let gm = 0;
  for (gm = 0; gm < 13 && gd > sal_a[gm]; gm++) gd -= sal_a[gm];
  return [gy, gm, gd];
}

export interface JalaliDate {
  date: Date;
  jy: number;
  jm: number;
  jd: number;
  label: string;
  short: string;
}

export function toJalaliDate(d: Date | string | null | undefined): JalaliDate | null {
  if (!d) return null;
  const date = typeof d === 'string' ? new Date(d) : d;
  if (!(date instanceof Date) || isNaN(date.getTime())) return null;
  const [jy, jm, jd] = toJalali(date.getFullYear(), date.getMonth() + 1, date.getDate());
  return {
    date,
    jy,
    jm,
    jd,
    label: `${faDigits(jd)} ${JMONTHS[jm - 1]} ${faDigits(jy)}`,
    short: `${faDigits(jy)}/${faDigits(String(jm).padStart(2, '0'))}/${faDigits(String(jd).padStart(2, '0'))}`,
  };
}

/** «12/Sep/26 10:02 AM» → تاریخ شمسی */
export function parseJiraDate(s: string | null | undefined): JalaliDate | null {
  const m = String(s || '').match(/(\d{1,2})\/([A-Za-z]{3})\/(\d{2,4})/);
  if (!m) return null;
  const d = +m[1];
  const mo = MONTHS_EN[m[2].toLowerCase()];
  const y0 = +m[3];
  if (!mo) return null;
  const gy = y0 < 100 ? 2000 + y0 : y0;
  return toJalaliDate(new Date(gy, mo - 1, d));
}

/** سال شمسی یک تاریخ میلادی */
export function jalaliYearOf(d: Date): number {
  return toJalali(d.getFullYear(), d.getMonth() + 1, d.getDate())[0];
}

/** تبدیل «۱۴۰۵/۰۵/۱۲» یا «1405-05-12» به Date میلادی */
export function jalaliStringToDate(s: string): Date | null {
  const t = String(s).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  const m = t.match(/(\d{4})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{1,2})/);
  if (!m) return null;
  const [gy, gm, gd] = toGregorian(+m[1], +m[2], +m[3]);
  return new Date(gy, gm - 1, gd);
}
