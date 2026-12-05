/* ============================================================================
 *  نرمال‌سازی متن فارسی و تطبیق نام‌ها
 *  پورت مستقیم از موتور نسخهٔ قبلی داشبورد (core.js بخش‌های ۱ و ۲)
 *  در سامانهٔ جدید فقط هنگام Import (اکسل / Jira) لازم است، چون بعد از آن
 *  هویت افراد با شناسهٔ دیتابیس دنبال می‌شود، نه با متن نام.
 * ==========================================================================*/

const AR2FA: Record<string, string> = { ي: 'ی', ى: 'ی', ك: 'ک', ة: 'ه' };
const DIGITS: Record<string, string> = {
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
};

/** حذف نویسه‌های نامرئی، یکسان‌سازی «ی/ک» و فشرده کردن فاصله‌ها */
export function normText(s: unknown): string {
  if (s === null || s === undefined) return '';
  let t = String(s).replace(/[‌‎‏‪-‮]/g, ' ');
  t = t.replace(/[يىكة]/g, (c) => AR2FA[c] || c);
  t = t.replace(/[۰-۹٠-٩]/g, (d) => DIGITS[d] || d);
  return t.replace(/\s+/g, ' ').trim();
}

export function faDigits(s: string | number): string {
  return String(s).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
}

export function enDigits(s: string): string {
  return String(s).replace(/[۰-۹٠-٩]/g, (d) => DIGITS[d] || d);
}

/* ------------------------------------------------ تطبیق نام فارسی ↔ لاتین -- */

const FA_MAP: Record<string, string> = {
  'ا': 'a', 'آ': 'a', 'ب': 'b', 'پ': 'p', 'ت': 't', 'ث': 's', 'ج': 'j', 'چ': 'c',
  'ح': 'h', 'خ': 'x', 'د': 'd', 'ذ': 'z', 'ر': 'r', 'ز': 'z', 'ژ': 'j', 'س': 's',
  'ش': 'c', 'ص': 's', 'ض': 'z', 'ط': 't', 'ظ': 'z', 'ع': 'a', 'غ': 'g', 'ف': 'f',
  'ق': 'g', 'ک': 'k', 'گ': 'g', 'ل': 'l', 'م': 'm', 'ن': 'n', 'و': 'v', 'ه': 'h',
  'ی': 'i', 'ء': '', 'ئ': 'i', 'أ': 'a', 'إ': 'a', 'ؤ': 'v', 'ّ': '',
};
const VOWELS = /[aeiouy]/g;

const collapse = (s: string) => s.replace(/(.)\1+/g, '$1');

/** اسکلت آوایی یک واژهٔ فارسی؛ keepV=false مصوت‌ها را حذف می‌کند */
function faWordSkeleton(w: string, keepV: boolean): string {
  let out = '';
  for (const ch of w) {
    const c = FA_MAP[ch];
    if (c === undefined) continue;
    out += c;
  }
  if (!keepV) out = out.replace(VOWELS, '');
  return collapse(out);
}

function latWordSkeleton(w: string, keepV: boolean): string {
  let x = w.toLowerCase().replace(/[^a-z]/g, '');
  x = x
    .replace(/kh/g, 'x')
    .replace(/sh/g, 'c')
    .replace(/ch/g, 'c')
    .replace(/zh/g, 'j')
    .replace(/gh/g, 'g')
    .replace(/q/g, 'g')
    .replace(/ee|ei|ey|y/g, 'i')
    .replace(/oo|ou|ow/g, 'v')
    .replace(/w/g, 'v')
    .replace(/e|o|u/g, 'a');
  if (!keepV) x = x.replace(VOWELS, '');
  return collapse(x);
}

function lev(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  const cur = new Array<number>(n + 1);
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = cur.slice();
  }
  return prev[n];
}

const tokEq = (a: string, b: string) =>
  a === b || (Math.min(a.length, b.length) >= 4 && lev(a, b) <= 1);
const ratio = (a: string, b: string) =>
  !a.length && !b.length ? 1 : 1 - lev(a, b) / Math.max(a.length, b.length);
const join = (arr: string[]) => collapse(arr.join(''));

function subsetScore(t1: string[], t2: string[]): number {
  const [short, long] = t1.length <= t2.length ? [t1, t2] : [t2, t1];
  const used = new Set<number>();
  let hit = 0;
  short.forEach((s) => {
    for (let i = 0; i < long.length; i++) {
      if (used.has(i)) continue;
      if (tokEq(s, long[i])) {
        used.add(i);
        hit++;
        break;
      }
    }
  });
  return short.length ? hit / short.length : 0;
}

const HONORIFIC_LAT = /^(seyed|seyyed|sayed|sayyed|sayyid|mir|haj|hajj)$/;
const HONORIFIC_FA = /^(سید|سیّد|میر|حاج)$/;

/** در Jira نام به شکل «نام‌خانوادگی، نام» است */
function splitLat(name: string, keepV: boolean) {
  const parts = String(name).split(',');
  const fam = (parts[0] || '').split(/\s+/).filter(Boolean);
  const giv = (parts.slice(1).join(' ') || '').split(/\s+/).filter(Boolean);
  const sk = (ws: string[]) =>
    ws
      .filter((w) => !HONORIFIC_LAT.test(w.toLowerCase()))
      .map((w) => latWordSkeleton(w, keepV))
      .filter(Boolean);
  const F = sk(fam);
  const G = sk(giv);
  return { given: G.length ? G : F, family: G.length ? F : [] };
}

function wordsFa(name: string): string[] {
  return normText(name)
    .split(' ')
    .filter(Boolean)
    .filter((w) => !HONORIFIC_FA.test(w));
}

/** امتیاز تطبیق یک نام لاتین با یک نام فارسی (۰ تا ۱) */
export function simLatFa(latName: string, faName: string): number {
  let best = 0;
  for (const keepV of [true, false]) {
    const L = splitLat(latName, keepV);
    const fw = wordsFa(faName)
      .map((w) => faWordSkeleton(w, keepV))
      .filter(Boolean);
    if (!fw.length || !L.given.length) continue;

    const gl = join(L.given);
    const fl = join(L.family);
    for (let k = 1; k <= fw.length; k++) {
      const gf = join(fw.slice(0, k));
      const ff = join(fw.slice(k));
      const rg = ratio(gl, gf);
      const rf = ratio(fl, ff);
      const wg = Math.max(gl.length, gf.length);
      const wf = Math.max(fl.length, ff.length);
      const sc = (rg * wg + rf * wf) / (wg + wf || 1);
      if (sc > best) best = sc;
    }
    const flat = subsetScore([...L.given, ...L.family], fw);
    if (flat > best) best = flat;
  }
  return best;
}

/** امتیاز تطبیق دو املای فارسی */
export function simFaFa(a: string, b: string): number {
  let best = 0;
  for (const keepV of [true, false]) {
    const ta = wordsFa(a)
      .map((w) => faWordSkeleton(w, keepV))
      .filter(Boolean);
    const tb = wordsFa(b)
      .map((w) => faWordSkeleton(w, keepV))
      .filter(Boolean);
    if (!ta.length || !tb.length) continue;
    const s1 = ratio(join(ta), join(tb));
    const s2 = subsetScore(ta, tb);
    const sc = Math.max(s1, s2);
    if (sc > best) best = sc;
  }
  return best;
}

export const MATCH_MIN = 0.74;

/** بهترین گزینهٔ فارسی برای یک نام لاتین */
export function bestFaFor(
  latName: string,
  faList: string[],
): { name: string | null; score: number; margin: number } {
  let best: string | null = null;
  let bestScore = 0;
  let second = 0;
  for (let i = 0; i < faList.length; i++) {
    const sc = simLatFa(latName, faList[i]);
    if (sc > bestScore) {
      second = bestScore;
      bestScore = sc;
      best = faList[i];
    } else if (sc > second) second = sc;
  }
  return { name: best, score: bestScore, margin: bestScore - second };
}

/** خوشه‌بندی املاهای مختلف یک نام فارسی → نام متعارف */
export function canonicalMap(faNames: string[]): Record<string, string> {
  const uniq = Array.from(new Set(faNames.map(normText).filter(Boolean)));
  const parent = uniq.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < uniq.length; i++) {
    for (let j = i + 1; j < uniq.length; j++) {
      if (simFaFa(uniq[i], uniq[j]) >= 0.9) {
        const a = find(i);
        const b = find(j);
        if (a !== b) parent[a] = b;
      }
    }
  }
  const groups: Record<number, string[]> = {};
  uniq.forEach((n, i) => {
    const r = find(i);
    (groups[r] = groups[r] || []).push(n);
  });
  const map: Record<string, string> = {};
  Object.values(groups).forEach((g) => {
    const canon = g.slice().sort((a, b) => b.length - a.length || a.localeCompare(b))[0];
    g.forEach((n) => {
      map[n] = canon;
    });
  });
  return map;
}
