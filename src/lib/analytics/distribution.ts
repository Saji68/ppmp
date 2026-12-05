/* ============================================================================
 *  تحلیل توزیع نمرهٔ نهایی + جمله‌های تحلیلی فارسی
 *  پورت از core.js — بدون تغییر در منطق و متن‌ها
 * ==========================================================================*/

import { BANDS, TAGS, bandOf, pc, type PersonResult } from './compute';
import { faDigits } from './text';

const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
const r2 = (x: number) => Math.round(x * 100) / 100;

export function quantile(sorted: number[], q: number): number | null {
  if (!sorted.length) return null;
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * q;
  const i = Math.floor(pos);
  const frac = pos - i;
  return sorted[i + 1] === undefined ? sorted[i] : sorted[i] + frac * (sorted[i + 1] - sorted[i]);
}

export interface Describe {
  n: number;
  mean: number;
  sd: number;
  min: number;
  max: number;
  q1: number;
  median: number;
  q3: number;
  iqr: number;
  skew: number;
  cv: number;
  sorted: number[];
}

/** آمار توصیفی یک بردار نمره */
export function describe(vals: number[]): Describe | null {
  if (!vals.length) return null;
  const s = vals.slice().sort((a, b) => a - b);
  const n = s.length;
  const m = mean(s);
  const sd = n > 1 ? Math.sqrt(s.reduce((a, x) => a + (x - m) * (x - m), 0) / (n - 1)) : 0;
  const q1 = quantile(s, 0.25) as number;
  const med = quantile(s, 0.5) as number;
  const q3 = quantile(s, 0.75) as number;
  const skew =
    sd > 0 && n > 2
      ? (n / ((n - 1) * (n - 2))) * s.reduce((a, x) => a + Math.pow((x - m) / sd, 3), 0)
      : 0;
  return {
    n, mean: r2(m), sd: r2(sd), min: s[0], max: s[n - 1],
    q1: r2(q1), median: r2(med), q3: r2(q3), iqr: r2(q3 - q1),
    skew: r2(skew), cv: m ? r2(sd / m) : 0, sorted: s,
  };
}

export interface Bin {
  lo: number;
  hi: number;
  n: number;
  names: string[];
}

/** هیستوگرام با گام دلخواه روی بازهٔ ۰ تا ۱۰۰ درصد */
export function histogram(items: { name: string; v: number }[], step = 10): Bin[] {
  const st = step || 10;
  const bins: Bin[] = [];
  for (let x = 0; x < 100 - 1e-9; x = r2(x + st)) {
    bins.push({ lo: r2(x), hi: r2(Math.min(100, x + st)), n: 0, names: [] });
  }
  items.forEach((it) => {
    let i = Math.floor(it.v / st);
    if (i < 0) i = 0;
    if (i >= bins.length) i = bins.length - 1;
    bins[i].n++;
    bins[i].names.push(it.name);
  });
  return bins;
}

export const SHAPE: Record<string, string> = {
  tight: 'فشرده', wide: 'پراکنده', normal: 'متعارف',
  left: 'چوله به چپ', right: 'چوله به راست', sym: 'تقریباً متقارن',
};

export interface Insight {
  kind: 'info' | 'warn' | 'bad' | 'ok';
  title: string;
  text: string;
}

export interface DistributionResult {
  stats: Describe | null;
  bins: Bin[];
  bands: (typeof BANDS[number] & { n: number; share: number; names: string[] })[];
  basis: { full: string[]; mgr: string[]; stk: string[] };
  calib: {
    decided: number;
    changed: number;
    pairs: { name: string; from: number; to: number; delta: number }[];
    shift: number | null;
    approvedStats: Describe | null;
  };
  shape: {
    spread: string;
    skewDir: string;
    topShare: number;
    nearMean: number;
    biggest: Bin;
    distinct: number;
  } | null;
  top: { name: string; v: number }[];
  bottom: { name: string; v: number }[];
  noScore: string[];
  insights: Insight[];
}

export interface DistributionOptions {
  step?: number;
  inflateBand?: number;
  inflateShare?: number;
  tightSd?: number;
  wideSd?: number;
  mode?: 'calc' | 'approved';
}

/**
 * تحلیل توزیع نمرهٔ نهایی.
 * mode='approved' یعنی مبنای نمودار، نمرهٔ تأییدشدهٔ کالیبراسیون است.
 */
export function distribution(
  peopleIn: PersonResult[],
  opts: DistributionOptions = {},
): DistributionResult {
  const o = {
    step: 10, inflateBand: 75, inflateShare: 0.6, tightSd: 11, wideSd: 22, mode: 'calc' as const,
    ...opts,
  };
  const isApproved = o.mode === 'approved';
  const valueOf = (p: PersonResult) => (isApproved ? p.approved : p.final);

  const scored = peopleIn.filter((p) => valueOf(p) !== null);
  const noScore = peopleIn.filter((p) => valueOf(p) === null);
  const items = scored.map((p) => ({ name: p.name, v: valueOf(p) as number, tags: p.tags }));
  const st = describe(items.map((i) => i.v));
  const bins = histogram(items, o.step);

  /* مبنای نمره: هر دو طرف / فقط مدیر / فقط ذی‌نفع */
  const basis = { full: [] as string[], mgr: [] as string[], stk: [] as string[] };
  scored.forEach((p) => {
    if (p.mgrScore !== null && p.stkMean !== null) basis.full.push(p.name);
    else if (p.mgrScore !== null) basis.mgr.push(p.name);
    else basis.stk.push(p.name);
  });

  const bands = BANDS.map((b) => {
    const list = items.filter((i) => i.v >= b.lo && i.v < b.hi);
    return {
      ...b,
      n: list.length,
      share: st ? list.length / st.n : 0,
      names: list.sort((a, b2) => b2.v - a.v).map((i) => i.name + ' (' + pc(i.v) + ')'),
    };
  });

  /* کالیبراسیون: نمرهٔ تأییدشده در برابر محاسبه‌شده */
  const calib: DistributionResult['calib'] = {
    decided: 0, changed: 0, pairs: [], shift: null, approvedStats: null,
  };
  const appVals: number[] = [];
  const withApproved: PersonResult[] = [];
  peopleIn.forEach((p) => {
    const a = p.approved;
    if (a === null || a === undefined || !isFinite(a) || p.final === null) return;
    calib.decided++;
    appVals.push(a);
    withApproved.push(p);
    const d = r2(a - p.final);
    if (Math.abs(d) >= 0.01) {
      calib.changed++;
      calib.pairs.push({ name: p.name, from: p.final, to: r2(a), delta: d });
    }
  });
  calib.pairs.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  if (appVals.length) {
    calib.approvedStats = describe(appVals);
    calib.shift = r2(
      (calib.approvedStats as Describe).mean - mean(withApproved.map((p) => p.final as number)),
    );
  }

  if (!st) {
    return {
      stats: null, bins, bands, basis, calib, shape: null,
      top: [], bottom: [], noScore: noScore.map((p) => p.name), insights: [],
    };
  }

  /* شکل توزیع */
  const topShare = bands.filter((b) => b.lo >= o.inflateBand).reduce((s, b) => s + b.share, 0);
  const nearMean = items.filter((i) => Math.abs(i.v - st.mean) <= 10).length / st.n;
  const biggest = bins.reduce((a, b) => (b.n > a.n ? b : a), bins[0]);
  const shape = {
    spread: st.sd <= o.tightSd ? 'tight' : st.sd >= o.wideSd ? 'wide' : 'normal',
    skewDir: st.skew <= -0.35 ? 'left' : st.skew >= 0.35 ? 'right' : 'sym',
    topShare: r2(topShare),
    nearMean: r2(nearMean),
    biggest,
    distinct: new Set(items.map((i) => i.v)).size,
  };

  const sortedItems = items.slice().sort((a, b) => b.v - a.v);
  const top = sortedItems.slice(0, 3).map((i) => ({ name: i.name, v: i.v }));
  const bottom = sortedItems.slice(-3).reverse().map((i) => ({ name: i.name, v: i.v }));

  /* ---- جمله‌های تحلیلی ---- */
  const ins: Insight[] = [];
  const P = (x: number) => faDigits(Math.round(x * 100)) + '٪';
  const N = (x: number) => pc(x);
  const D = (x: number) => faDigits(Number(x).toFixed(2)).replace(/\./g, '٫');
  const U = (x: number) => faDigits(Math.round(x)) + ' واحد درصد';

  ins.push({
    kind: 'info',
    title: 'مرکز توزیع',
    text:
      `نمرهٔ نهایی برای ${faDigits(st.n)} نفر محاسبه شده است. میانگین ${N(st.mean)} و میانه ${N(st.median)} است؛ ` +
      (Math.abs(st.mean - st.median) < 2
        ? 'نزدیکی این دو یعنی نمرهٔ چند نفر خاص، تصویر کلی را جابه‌جا نکرده است.'
        : `فاصلهٔ ${U(Math.abs(st.mean - st.median))} میان آن‌ها یعنی چند نمرهٔ ${st.mean < st.median ? 'پایین' : 'بالا'} میانگین را نسبت به وضعیت اکثریت ${st.mean < st.median ? 'پایین' : 'بالا'} کشیده‌اند.`) +
      ` نیمهٔ میانی افراد بین ${N(st.q1)} تا ${N(st.q3)} قرار دارند.`,
  });

  if (shape.spread === 'tight') {
    ins.push({
      kind: 'warn',
      title: 'فشردگی نمرات',
      text:
        `انحراف معیار فقط ${U(st.sd)} است و ${P(shape.nearMean)} افراد در فاصلهٔ ده واحدی از میانگین جمع شده‌اند. ` +
        `عملاً همهٔ نمرات یک عدد را تکرار می‌کنند و این توزیع برای تصمیم‌هایی مثل ارتقا یا پاداش، قدرت تفکیک لازم را ندارد. ` +
        `در جلسهٔ کالیبراسیون لازم است ارزیاب‌ها تفاوت‌های واقعی را صریح‌تر بیان کنند.`,
    });
  } else if (shape.spread === 'wide') {
    ins.push({
      kind: 'warn',
      title: 'پراکندگی زیاد',
      text:
        `انحراف معیار ${U(st.sd)} و دامنه از ${N(st.min)} تا ${N(st.max)} است. این پراکندگی یا واقعاً تفاوت عملکردی بزرگی را نشان می‌دهد، ` +
        `یا نشانهٔ آن است که ارزیاب‌ها معیار مشترکی از «سطح انتظار» ندارند. پیش از استفاده از این نمرات، تب «ارزیاب‌ها» را برای تشخیص سخت‌گیرها و سهل‌گیرها ببینید.`,
    });
  } else {
    ins.push({
      kind: 'ok',
      title: 'پراکندگی متعارف',
      text: `انحراف معیار ${U(st.sd)} در محدودهٔ سالم است؛ نمرات نه آن‌قدر فشرده‌اند که تفکیک‌ناپذیر شوند و نه آن‌قدر پراکنده که به بی‌معیاری ارزیاب‌ها مشکوک شویم.`,
    });
  }

  if (Math.round(topShare * 100) >= Math.round(o.inflateShare * 100)) {
    ins.push({
      kind: 'bad',
      title: 'نشانهٔ تورم نمره',
      text:
        `${P(topShare)} افراد نمرهٔ ${pc(o.inflateBand)} یا بالاتر گرفته‌اند. وقتی اکثریت در بالاترین باندها جمع می‌شوند، نمره دیگر عملکرد را از هم جدا نمی‌کند ` +
        `و بیشتر بازتاب فرهنگ تعارف در ارزیابی است تا تفاوت واقعی. توصیه می‌شود در جلسهٔ کالیبراسیون، رتبه‌بندی نسبی افراد هم‌نقش بررسی شود، نه فقط عدد مطلق.`,
    });
  }

  if (shape.skewDir !== 'sym') {
    ins.push({
      kind: 'info',
      title: 'شکل توزیع: ' + SHAPE[shape.skewDir],
      text:
        shape.skewDir === 'left'
          ? `توده نمرات در سمت بالا جمع شده و دم توزیع به سمت پایین کشیده شده (شاخص چولگی ${D(Math.abs(st.skew))} به چپ). یعنی اکثریت نمرهٔ بالایی دارند و تعداد کمی به‌وضوح پایین‌تر هستند؛ همان چند نفر معمولاً موضوع اصلی جلسهٔ کالیبراسیون‌اند.`
          : `توده نمرات در سمت پایین جمع شده و دم توزیع به سمت بالا کشیده شده (شاخص چولگی ${D(Math.abs(st.skew))} به راست). یعنی اکثریت در سطح میانی یا پایین‌اند و تعداد کمی به‌وضوح بالاتر؛ بررسی کنید آیا این چند نفر واقعاً متمایزند یا ارزیاب متفاوتی داشته‌اند.`,
    });
  }

  if (shape.biggest && st.n && shape.biggest.n / st.n >= 0.4) {
    ins.push({
      kind: 'warn',
      title: 'تمرکز در یک بازه',
      text:
        `${P(shape.biggest.n / st.n)} افراد (${faDigits(shape.biggest.n)} نفر) در همان بازهٔ ${N(shape.biggest.lo)} تا ${N(shape.biggest.hi)} قرار گرفته‌اند. ` +
        `درون این گروه، نمره تقریباً هیچ تمایزی ایجاد نمی‌کند و برای تصمیم‌گیری باید به متن نظرها و تگ‌ها تکیه کرد.`,
    });
  }

  if (basis.mgr.length || basis.stk.length) {
    const part: string[] = [];
    if (basis.mgr.length) part.push(`${faDigits(basis.mgr.length)} نفر فقط نمرهٔ مدیر دارند`);
    if (basis.stk.length) part.push(`${faDigits(basis.stk.length)} نفر فقط نمرهٔ ذی‌نفعان`);
    ins.push({
      kind: 'bad',
      title: 'مبنای نمره یکسان نیست',
      text:
        `نمرهٔ ${faDigits(basis.mgr.length + basis.stk.length)} نفر از ${faDigits(st.n)} نفر با فرمول کامل ساخته نشده است: ${part.join(' و ')}. ` +
        `نمرهٔ این افراد روی مقیاس متفاوتی نسبت به بقیه قرار دارد و مقایسهٔ مستقیم آن‌ها با کسانی که هر دو طرف را دارند، دقیق نیست. ` +
        `بهترین اقدام، تکمیل ارزیابی‌های جامانده پیش از نهایی‌سازی است.`,
    });
  }

  const flaggedTop = items.filter((i) => i.v >= o.inflateBand && i.tags.indexOf(TAGS.HIGH) !== -1).length;
  const flaggedLow = items.filter((i) => i.v <= 40 && i.tags.indexOf(TAGS.LOW) !== -1).length;
  const flaggedDiff = items.filter((i) => i.tags.indexOf(TAGS.DIFF) !== -1).length;
  if (flaggedTop || flaggedLow || flaggedDiff) {
    const part: string[] = [];
    if (flaggedTop)
      part.push(`${faDigits(flaggedTop)} نفر از افراد بالای ${pc(o.inflateBand)} تگ «${TAGS.HIGH}» دارند`);
    if (flaggedLow) part.push(`${faDigits(flaggedLow)} نفر در باندهای پایین تگ «${TAGS.LOW}» دارند`);
    if (flaggedDiff)
      part.push(`${faDigits(flaggedDiff)} نفر تگ «${TAGS.DIFF}» دارند که نمرهٔ نهایی‌شان میانگین دو نگاه متفاوت است`);
    ins.push({
      kind: 'warn',
      title: 'کیفیت دادهٔ پشت نمره',
      text: part.join('؛ ') + '. نمرهٔ نهایی این افراد پیش از تأیید باید در جلسه بررسی شود، چون عدد به‌تنهایی تصویر درستی نمی‌دهد.',
    });
  }

  if (noScore.length) {
    ins.push(
      isApproved
        ? {
            kind: 'warn',
            title: 'هنوز تأیید نشده',
            text:
              `${faDigits(noScore.length)} نفر هنوز نمرهٔ تأییدشده ندارند و در این نمودار نیامده‌اند. ` +
              `تا وقتی وضعیت آن‌ها مشخص نشود، این توزیع فقط بخشی از سازمان را نشان می‌دهد.`,
          }
        : {
            kind: 'bad',
            title: 'بدون نمرهٔ نهایی',
            text:
              `${faDigits(noScore.length)} نفر هیچ نمره‌ای دریافت نکرده‌اند و در این توزیع نیامده‌اند: ${noScore.slice(0, 8).map((p) => p.name).join('، ')}${noScore.length > 8 ? ' و ...' : ''}. ` +
              `تا وقتی ارزیابی آن‌ها ثبت نشود، هر میانگین سازمانی ناقص است.`,
          },
    );
  }

  if (!isApproved) {
    if (calib.decided) {
      ins.push({
        kind: calib.changed || calib.pairs.length ? 'info' : 'ok',
        title: 'اثر کالیبراسیون',
        text:
          `برای ${faDigits(calib.decided)} نفر تصمیم ثبت شده است` +
          (calib.pairs.length
            ? `، که نمرهٔ ${faDigits(calib.pairs.length)} نفرشان در جلسه تغییر کرده و میانگین تأییدشده ${(calib.shift as number) >= 0 ? 'به‌اندازهٔ ' + U(Math.abs(calib.shift as number)) + ' بالاتر' : 'به‌اندازهٔ ' + U(Math.abs(calib.shift as number)) + ' پایین‌تر'} از نمرهٔ محاسبه‌شده است. اگر این جابه‌جایی یک‌طرفه و بزرگ باشد، یعنی فرمول با قضاوت واقعی مدیران هم‌راستا نیست و بهتر است وزن‌ها بازبینی شود.`
            : ` و هیچ‌کدام تغییر نکرده‌اند؛ یعنی خروجی فرمول با قضاوت جلسه هم‌خوان بوده است.`),
      });
    } else {
      ins.push({
        kind: 'info',
        title: 'هنوز تأیید نشده',
        text: `برای هیچ‌کس تصمیم کالیبراسیون ثبت نشده است. در تب «تحلیل و تگ‌ها» می‌توانید برای هر نفر یکی از حالت‌های تأیید را انتخاب کنید تا ستون نمرهٔ تأییدشده در همین نمودار و در خروجی اکسل پر شود.`,
      });
    }
  }

  return { stats: st, bins, bands, basis, calib, shape, top, bottom, noScore: noScore.map((p) => p.name), insights: ins };
}
