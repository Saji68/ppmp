import { Fragment } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  BANDS,
  LEAN_LABEL,
  SCALES,
  SCALE_KEYS,
  SHAPE,
  TAGS,
  TAG_ORDER,
  distribution,
  normText,
  type Cell,
  type DistributionResult,
} from '@/lib/analytics';
import { analyzeCycle, defaultCycleId, listCycles } from '@/lib/analytics/load';
import { CYCLE_STATUS_LABEL, DECISION_LABEL, LEAN_CLASS, TAG_CLASS, dotClass, fa, num, pct } from '@/lib/format';
import DecisionCell from '@/components/admin/analytics/DecisionCell';
import PersonDrawer, { type DrawerPersonData } from '@/components/admin/analytics/PersonDrawer';
import TagChips, { type TagChipDef } from '@/components/admin/analytics/TagChips';
import TextsFilter, { type TextRow } from '@/components/admin/analytics/TextsFilter';

export const dynamic = 'force-dynamic';

const TABS: { key: string; label: string }[] = [
  { key: 'analysis', label: 'تحلیل و تگ‌ها' },
  { key: 'dist', label: 'توزیع نمرهٔ نهایی' },
  { key: 'comments', label: 'نظرها' },
  { key: 'texts', label: 'توضیحات' },
  { key: 'pending', label: 'نظر نداده‌ها' },
  { key: 'reviewers', label: 'ارزیاب‌ها' },
  { key: 'guide', label: 'راهنما' },
];

/** فقط تگ‌های قابل‌فیلتر در نوار بالا — مطابق نسخهٔ قبلی داشبورد */
const CHIP_TAGS: string[] = [TAGS.HIGH, TAGS.LOW, TAGS.DIFF, TAGS.CONFLICT];

const TAG_VAR: Record<string, string> = {
  [TAGS.HIGH]: '--hi',
  [TAGS.LOW]: '--lo',
  [TAGS.DIFF]: '--diff',
  [TAGS.CONFLICT]: '--conf',
  [TAGS.OK]: '--ok',
  [TAGS.THIN]: '--mute',
  [TAGS.NONE]: '--mute',
};

const BAND_NO: Record<string, number> = { b1: 1, b2: 2, b3: 3, b4: 4, b5: 5 };
const KIND_LABEL: Record<string, string> = { bad: 'نیازمند اقدام', warn: 'هشدار', ok: 'سالم', info: 'توضیح' };
const REVIEWER_STYLE_CLASS: Record<string, string> = { 'سهل‌گیر': 't-hi', 'سخت‌گیر': 't-diff', متعادل: 't-ok' };

/** فرمت‌دهی درصدهای کسری صفر تا یک (نرخ تکمیل، سهم یک باند) با علامت درصد */
const pctFrac = (x: number) => pct(x * 100);

function buildHref(params: Record<string, string | undefined>) {
  const usp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v) usp.set(k, v);
  });
  const qs = usp.toString();
  return `/admin/analytics${qs ? `?${qs}` : ''}`;
}

function matchName(name: string, q: string) {
  if (!q) return true;
  return normText(name).indexOf(normText(q)) !== -1;
}

/** نقطهٔ نمرهٔ یک ارزیاب برای یک نفر — عیناً پورت‌شده از dotEl نسخهٔ قبلی */
function dotSpan(c: Cell, anonymous: boolean, key: string | number) {
  const label = anonymous ? c.role : c.name;
  if (c.state === 'none') {
    return (
      <span key={key} className="dot none" title="ارزیاب تعیین نشده">
        ·
      </span>
    );
  }
  if (c.state === 'missing') {
    return <span key={key} className="dot miss" title={`${label} — نظر ثبت نشده`} />;
  }
  if (c.score === null) {
    return (
      <span key={key} className="dot none" title={`${label} — ${c.comment}`}>
        —
      </span>
    );
  }
  const hasLevel = c.level !== null && c.level !== undefined;
  const detail = hasLevel
    ? `گزینهٔ ${fa(c.level as number)} از ${fa(c.levelMax as number)} → ${pct(c.score)}`
    : pct(c.score);
  return (
    <span key={key} className={`dot ${dotClass(c.score)}`} title={`${label} — ${c.comment}\n${detail}`}>
      {hasLevel ? fa(c.level as number) : '٪'}
    </span>
  );
}

/** نمودار هیستوگرام نمرهٔ نهایی با نوار میان‌چارکی و نشانگر میانگین/میانه — پورت histChart */
function HistChart({ d }: { d: DistributionResult }) {
  const st = d.stats!;
  const maxN = Math.max(1, ...d.bins.map((b) => b.n));
  const w = 100 / d.bins.length;

  return (
    <div className="hist">
      <div className="hist-plot">
        {st.q3 > st.q1 ? (
          <div
            className="hist-iqr"
            style={{ left: `${st.q1}%`, width: `${st.q3 - st.q1}%` }}
            title={`نیمهٔ میانی افراد: ${pct(st.q1)} تا ${pct(st.q3)}`}
          />
        ) : null}

        {d.bins.map((b, i) => {
          const h = (b.n / maxN) * 82;
          const barH = Math.max(h, b.n ? 2 : 0.6);
          const names = b.names.slice(0, 12).join('، ') + (b.names.length > 12 ? ' و ...' : '');
          return (
            <div key={i}>
              <div
                className={`hbar${b.n === 0 ? ' zero' : ''}${b.hi <= 50 ? ' low' : ''}`}
                style={{ left: `calc(${i * w}% + 2px)`, width: `calc(${w}% - 4px)`, height: `${barH}%` }}
                title={`نمرهٔ ${pct(b.lo)} تا ${pct(b.hi)} — ${fa(b.n)} نفر${b.n ? '\n' + names : ''}`}
              />
              {b.n ? (
                <div className="hn" style={{ left: `${i * w}%`, width: `${w}%`, bottom: `calc(${h}% + 5px)` }}>
                  {fa(b.n)}
                </div>
              ) : null}
            </div>
          );
        })}

        <div className="hmark" style={{ left: `${st.mean}%` }} />
        <div
          className="hmark-lbl"
          style={{
            left: `${st.mean}%`,
            top: 0,
            transform: st.mean < 12 ? 'translateX(-10%)' : st.mean > 88 ? 'translateX(-90%)' : 'translateX(-50%)',
          }}
        >
          میانگین {pct(st.mean)}
        </div>
        <div className="hmark med" style={{ left: `${st.median}%` }} />
        <div
          className="hmark-lbl med"
          style={{
            left: `${st.median}%`,
            top: 22,
            transform: st.median < 12 ? 'translateX(-10%)' : st.median > 88 ? 'translateX(-90%)' : 'translateX(-50%)',
          }}
        >
          میانه {pct(st.median)}
        </div>
      </div>

      <div className="hist-axis">
        {[0, 25, 50, 75, 100].map((v) => (
          <span key={v} style={{ left: `${v}%` }}>
            {fa(v)}٪
          </span>
        ))}
        <span className="cap">نمرهٔ نهایی بر حسب درصد</span>
      </div>

      <div className="hlegend">
        <span>
          <i style={{ background: 'var(--bar)', width: 11, height: 11, borderRadius: 3, display: 'inline-block' }} />
          <em>نمرهٔ ۵۰٪ و بالاتر</em>
        </span>
        <span>
          <i style={{ background: 'var(--bar-low)', width: 11, height: 11, borderRadius: 3, display: 'inline-block' }} />
          <em>نمرهٔ زیر ۵۰٪ — نیازمند بررسی</em>
        </span>
        <span>
          <i style={{ background: 'var(--iqr)', width: 11, height: 11, borderRadius: 3, display: 'inline-block' }} />
          <em>نیمهٔ میانی افراد (چارک ۱ تا ۳)</em>
        </span>
        <span>
          <i className="line" style={{ background: 'var(--ink)' }} />
          <em>میانگین</em>
        </span>
        <span>
          <i className="line" style={{ background: 'var(--ink-3)' }} />
          <em>میانه</em>
        </span>
      </div>
    </div>
  );
}

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const cycles = await listCycles();

  if (!cycles.length) {
    return (
      <div className="content">
        <div className="pagehead">
          <div>
            <h1>داشبورد تحلیلی</h1>
            <p className="sub">هنوز هیچ دوره‌ای ایجاد نشده است.</p>
          </div>
        </div>
        <div className="panel empty">برای دیدن تحلیل، ابتدا از بخش «دوره‌های ارزیابی» یک دوره بسازید.</div>
      </div>
    );
  }

  const requestedCycle = sp.cycle && cycles.some((c) => c.id === sp.cycle) ? sp.cycle : null;
  const cycleId = requestedCycle || (await defaultCycleId()) || cycles[cycles.length - 1].id;

  const analytics = await analyzeCycle(cycleId);
  if (!analytics) notFound();
  const { cycle, result } = analytics;
  const anonymous = cycle.anonymity === 'ANONYMOUS';
  const st = result.stats;

  const tab = TABS.some((t) => t.key === sp.tab) ? sp.tab : 'analysis';
  const tagFilter = sp.tag && CHIP_TAGS.includes(sp.tag) ? sp.tag : '';
  const q = (sp.q || '').trim();
  const mode: 'calc' | 'approved' = sp.mode === 'approved' ? 'approved' : 'calc';

  const flagged = (st.tagCount[TAGS.HIGH] || 0) + (st.tagCount[TAGS.LOW] || 0) + (st.tagCount[TAGS.DIFF] || 0);
  const chips: TagChipDef[] = CHIP_TAGS.map((name) => ({ name, count: st.tagCount[name] || 0 }));
  const distMax = Math.max(1, ...Object.values(st.dist));
  const modalBand = BANDS.reduce((a, b) => ((st.dist[b.key] || 0) > (st.dist[a.key] || 0) ? b : a), BANDS[0]);

  function tabCount(key: string): number | null {
    if (key === 'analysis') return st.people;
    if (key === 'dist') return result.people.filter((p) => p.final !== null).length;
    if (key === 'comments') return st.people;
    if (key === 'texts') return st.withText;
    if (key === 'pending') return result.pending.length;
    if (key === 'reviewers') return result.reviewers.length;
    return null;
  }

  /** دادهٔ کشوی جزئیات — از همهٔ افراد دوره (نه فقط فهرست فیلترشده) تا از هر تب باز شود */
  const drawerPeople: DrawerPersonData[] = result.peopleByRow.map((p) => ({
    id: p.id,
    name: p.name,
    tags: p.tags,
    why: p.why,
    final: p.final,
    approved: p.approved,
    decisionStatus: p.decision?.status ?? null,
    mgrScore: p.mgrScore,
    stkMean: p.stkMean,
    avg: p.avg,
    range: p.range,
    wMgrUsed: p.wMgrUsed,
    wStkUsed: p.wStkUsed,
    done: p.done,
    assigned: p.assigned,
    self: p.self ? { score: p.self.score, comment: p.self.comment } : null,
    gapSelf: p.gapSelf,
    cells: p.cells.map((c) => ({
      role: c.role,
      displayName: anonymous ? c.role : c.name,
      state: c.state,
      score: c.score,
      level: c.level,
      levelMax: c.levelMax,
      comment: c.comment,
      leanLabel: c.sent ? LEAN_LABEL[c.sent.lean] : null,
      leanClass: c.sent ? LEAN_CLASS[c.sent.lean] : null,
      conflict: c.conflict,
    })),
    extras: p.extras.map((e) => ({
      reviewer: anonymous ? 'ارزیاب خارج از فهرست' : e.reviewer,
      score: e.score,
      text: e.text,
    })),
  }));

  let tabContent: React.ReactNode = null;

  if (tab === 'analysis') {
    const list = result.people.filter((p) => (!tagFilter || p.tags.some((t) => t === tagFilter)) && matchName(p.name, q));
    tabContent =
      list.length === 0 ? (
        <div className="panel empty">موردی با این فیلتر پیدا نشد.</div>
      ) : (
        <PersonDrawer people={drawerPeople}>
          <p className="sub">
            نمرهٔ نهایی برای {fa(st.decided)} نفر از {fa(st.people)} تعیین‌تکلیف شده.
          </p>
          <div className="tablewrap">
            <table>
              <thead>
                <tr>
                  <th>نام همکار</th>
                  <th className="num">نمره‌ها</th>
                  <th className="num">مدیر</th>
                  <th className="num">م. ذی‌نفعان</th>
                  <th className="num">نمرهٔ نهایی</th>
                  <th className="num">دامنه</th>
                  <th>تگ</th>
                  <th>وضعیت نمرهٔ نهایی</th>
                  <th className="num">نمرهٔ تأییدشده</th>
                  <th>توضیح</th>
                </tr>
              </thead>
              <tbody>
                {list.map((p) => (
                  <tr key={p.id} className="clickable" data-person-id={p.id}>
                    <td className="nm">{p.name}</td>
                    <td className="num">
                      <span className="dots">{p.cells.map((c, i) => dotSpan(c, anonymous, i))}</span>
                    </td>
                    <td className="num">{pct(p.mgrScore)}</td>
                    <td className="num">{pct(p.stkMean)}</td>
                    <td className="num calc">{pct(p.final)}</td>
                    <td className="num">{num(p.range, 0)}</td>
                    <td>
                      {p.tags.map((t) => (
                        <span key={t} className={`tag ${TAG_CLASS[t]}`}>
                          {t}
                        </span>
                      ))}
                    </td>
                    <DecisionCell
                      cycleId={cycleId}
                      employeeId={p.id}
                      personName={p.name}
                      final={p.final}
                      initialStatus={p.decision?.status ?? 'NONE'}
                      initialApprovedScore={p.decision?.approvedScore ?? null}
                    />
                    <td>
                      <span className="qt">{p.why}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </PersonDrawer>
      );
  } else if (tab === 'dist') {
    const anyApproved = result.people.some((p) => p.approved !== null);
    const effectiveMode: 'calc' | 'approved' = mode === 'approved' && !anyApproved ? 'calc' : mode;
    const peopleForDist =
      effectiveMode === 'approved' ? result.people.map((p) => ({ ...p, final: p.approved })) : result.people;
    const d = distribution(peopleForDist, { mode: effectiveMode });

    const head = (
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h3>توزیع نمرهٔ نهایی</h3>
          <p className="hint">
            {effectiveMode === 'approved'
              ? 'بر پایهٔ نمرهٔ تأییدشده در جلسهٔ کالیبراسیون. هر ستون تعداد افرادی است که نمره‌شان در آن بازهٔ ده‌درصدی افتاده.'
              : `بر پایهٔ نمرهٔ وزنی محاسبه‌شده (${pct(cycle.weightManager * 100)} مدیر + ${pct(cycle.weightStakeholder * 100)} میانگین ذی‌نفعان). هر ستون تعداد افرادی است که نمره‌شان در آن بازهٔ ده‌درصدی افتاده.`}
          </p>
        </div>
        {anyApproved ? (
          <div className="seg">
            <Link
              href={buildHref({ cycle: cycleId, tab: 'dist', mode: 'calc' })}
              aria-current={effectiveMode === 'calc' ? 'true' : undefined}
            >
              نمرهٔ محاسبه‌شده
            </Link>
            <Link
              href={buildHref({ cycle: cycleId, tab: 'dist', mode: 'approved' })}
              aria-current={effectiveMode === 'approved' ? 'true' : undefined}
            >
              نمرهٔ تأییدشده
            </Link>
          </div>
        ) : null}
      </div>
    );

    if (!d.stats) {
      tabContent = (
        <div className="panel">
          {head}
          <div className="empty">هنوز هیچ نمرهٔ نهایی‌ای برای رسم وجود ندارد.</div>
        </div>
      );
    } else {
      const dst = d.stats;
      const shape = d.shape!;
      tabContent = (
        <div>
          <div className="panel">
            {head}
            <HistChart d={d} />
          </div>

          <div className="statgrid mt14">
            <div className="stat">
              <div className="k">تعداد نمره‌شده</div>
              <div className="v">{fa(dst.n)}</div>
              <div className="s">از {fa(st.people)} همکار</div>
            </div>
            <div className="stat">
              <div className="k">میانگین</div>
              <div className="v">{pct(dst.mean)}</div>
              <div className="s">میانهٔ {pct(dst.median)}</div>
            </div>
            <div className="stat">
              <div className="k">انحراف معیار</div>
              <div className="v">{num(dst.sd, 0)}</div>
              <div className="s">واحد درصد — {SHAPE[shape.spread]}</div>
            </div>
            <div className="stat">
              <div className="k">دامنه</div>
              <div className="v">
                {pct(dst.min)}–{pct(dst.max)}
              </div>
              <div className="s">کمینه تا بیشینه</div>
            </div>
            <div className="stat">
              <div className="k">نیمهٔ میانی</div>
              <div className="v">
                {pct(dst.q1)}–{pct(dst.q3)}
              </div>
              <div className="s">دامنهٔ میان‌چارکی {num(dst.iqr, 0)}</div>
            </div>
            <div className="stat">
              <div className="k">شکل توزیع</div>
              <div className="v">{SHAPE[shape.skewDir]}</div>
              <div className="s">{pctFrac(shape.topShare)} بالای ۷۵٪</div>
            </div>
          </div>

          <div className="panel mt14">
            <h3>باندهای عملکردی</h3>
            <p className="hint">هر نفر بر اساس نمرهٔ نهایی در یکی از این پنج باند قرار می‌گیرد. برای دیدن نام‌ها، نشانگر را روی نوار نگه دارید.</p>
            {d.bands.map((b) => (
              <div
                key={b.key}
                className={`bandrow${b.lo === 0 ? ' lowband' : ''}`}
                title={b.names.length ? b.names.join('، ') : 'کسی در این باند نیست'}
              >
                <div className="t">
                  <span>{b.label}</span>
                  <small>{b.hint}</small>
                </div>
                <div className="r">{b.range}</div>
                <span className="track">
                  <span className="fill" style={b.n ? { width: `${(b.share * 100).toFixed(1)}%` } : { display: 'none' }} />
                </span>
                <div className="c">
                  {fa(b.n)} نفر · {pctFrac(b.share)}
                </div>
              </div>
            ))}
          </div>

          <div className="grid2 mt14">
            <div className="panel">
              <h3>بالاترین نمره‌ها</h3>
              <p className="hint">سه نمرهٔ بالای فهرست</p>
              <ul className="an-xlist">
                {d.top.map((i, idx) => (
                  <li key={idx}>
                    <span>{i.name}</span>
                    <b>{pct(i.v)}</b>
                  </li>
                ))}
              </ul>
            </div>
            <div className="panel">
              <h3>پایین‌ترین نمره‌ها</h3>
              <p className="hint">سه نمرهٔ پایین فهرست</p>
              <ul className="an-xlist">
                {d.bottom.map((i, idx) => (
                  <li key={idx}>
                    <span>{i.name}</span>
                    <b>{pct(i.v)}</b>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {d.basis.mgr.length || d.basis.stk.length ? (
            <div className="panel mt14">
              <h3>مبنای محاسبهٔ نمره</h3>
              <p className="hint">نمرهٔ افرادی که فقط یک طرف ارزیابی‌شان ثبت شده، با وزن ۱ همان طرف ساخته شده و با بقیه هم‌مقیاس نیست.</p>
              {[
                {
                  lab: `هر دو طرف (${pct(cycle.weightManager * 100)} مدیر + ${pct(cycle.weightStakeholder * 100)} ذی‌نفعان)`,
                  list: d.basis.full,
                  low: false,
                },
                { lab: 'فقط نمرهٔ مدیر', list: d.basis.mgr, low: true },
                { lab: 'فقط نمرهٔ ذی‌نفعان', list: d.basis.stk, low: true },
              ].map((row) => {
                const share = dst.n ? row.list.length / dst.n : 0;
                return (
                  <div
                    key={row.lab}
                    className={`bandrow${row.low ? ' lowband' : ''}`}
                    title={row.list.length ? row.list.join('، ') : '—'}
                  >
                    <div className="t">
                      <span>{row.lab}</span>
                    </div>
                    <div className="r" />
                    <span className="track">
                      <span className="fill" style={row.list.length ? { width: `${(share * 100).toFixed(1)}%` } : { display: 'none' }} />
                    </span>
                    <div className="c">
                      {fa(row.list.length)} نفر · {pctFrac(share)}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}

          {effectiveMode === 'calc' && d.calib.pairs.length ? (
            <div className="panel mt14">
              <h3>تغییرات جلسهٔ کالیبراسیون</h3>
              <p className="hint">
                {fa(d.calib.pairs.length)} نفر از {fa(d.calib.decided)} نفرِ تعیین‌تکلیف‌شده، نمرهٔ متفاوتی از خروجی فرمول گرفته‌اند.
              </p>
              <div className="tablewrap">
                <table>
                  <thead>
                    <tr>
                      <th>نام همکار</th>
                      <th className="num">محاسبه‌شده</th>
                      <th className="num">تأییدشده</th>
                      <th className="num">تغییر</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.calib.pairs.map((p, i) => (
                      <tr key={i}>
                        <td className="nm">{p.name}</td>
                        <td className="num">{pct(p.from)}</td>
                        <td className="num">{pct(p.to)}</td>
                        <td className="num">
                          <span className={`finalv ${p.delta > 0 ? 'okv' : 'changed'}`}>
                            {p.delta > 0 ? '+' : '−'}
                            {num(Math.abs(p.delta), 0)} واحد
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          <h3 className="mt20" style={{ fontSize: 13, color: 'var(--ink-2)' }}>
            تحلیل خودکار توزیع
          </h3>
          <div className="insights">
            {d.insights.map((ins, i) => (
              <div key={i} className={`ins k-${ins.kind}`}>
                <h4>
                  <span>{ins.title}</span>
                  <span className="badge">{KIND_LABEL[ins.kind]}</span>
                </h4>
                <p>{ins.text}</p>
              </div>
            ))}
          </div>
        </div>
      );
    }
  } else if (tab === 'comments') {
    const list = result.peopleByRow.filter(
      (p) => (!tagFilter || p.tags.some((t) => t === tagFilter)) && matchName(p.name, q),
    );
    tabContent =
      list.length === 0 ? (
        <div className="panel empty">موردی با این فیلتر پیدا نشد.</div>
      ) : (
        <PersonDrawer people={drawerPeople}>
          <div className="tablewrap">
            <table>
              <thead>
                <tr>
                  <th>نام همکار</th>
                  <th>نظرهای دریافتی</th>
                  <th className="num">ثبت</th>
                </tr>
              </thead>
              <tbody>
                {list.map((p) => (
                  <tr key={p.id} className="clickable" data-person-id={p.id}>
                    <td className="nm">{p.name}</td>
                    <td>
                      {p.cells.length === 0 ? (
                        <span className="muted small">ارزیابی برای این فرد تعریف نشده است.</span>
                      ) : (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                          {p.cells.map((c, i) => (
                            <div key={i} className="an-qrow" style={{ maxWidth: 280, marginBottom: 0 }}>
                              {dotSpan(c, anonymous, `d${i}`)}
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div className="role">
                                  {c.role}
                                  {anonymous ? '' : ` — ${c.name}`}
                                </div>
                                {c.state === 'missing' ? (
                                  <span className="tag t-lo">نظر ثبت نشده</span>
                                ) : c.comment ? (
                                  <span className="cmt">{c.comment}</span>
                                ) : (
                                  <span className="muted small">بدون توضیح</span>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="num">
                      {fa(p.done)}/{fa(p.assigned)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </PersonDrawer>
      );
  } else if (tab === 'texts') {
    const allRows: TextRow[] = [];
    result.peopleByRow.forEach((p) => {
      p.cells.forEach((c) => {
        if (c.state === 'done' && c.comment) {
          allRows.push({
            personId: p.id,
            target: p.name,
            evaluatorLabel: anonymous ? c.role : c.name,
            role: c.role,
            score: c.score,
            scoreLabel: c.score === null ? '—' : pct(c.score),
            dotClass: c.score === null ? 'none' : dotClass(c.score),
            leanLabel: c.sent ? LEAN_LABEL[c.sent.lean] : null,
            leanClass: c.sent ? LEAN_CLASS[c.sent.lean] : null,
            conflict: c.conflict,
            comment: c.comment,
          });
        }
      });
    });
    const filteredRows = allRows.filter((r) => matchName(r.target, q) || matchName(r.evaluatorLabel, q));

    tabContent =
      allRows.length === 0 ? (
        <div className="panel empty">در این دوره هیچ توضیح متنی ثبت نشده است.</div>
      ) : filteredRows.length === 0 ? (
        <div className="panel empty">موردی با این فیلتر پیدا نشد.</div>
      ) : (
        <PersonDrawer people={drawerPeople}>
          <TextsFilter
            rows={filteredRows}
            totalCount={allRows.length}
            avgLen={st.avgLen}
            conflictCount={st.conflicts}
            leanCount={st.leanCount}
          />
        </PersonDrawer>
      );
  } else if (tab === 'pending') {
    const list = result.pending
      .filter((x) => matchName(x.reviewer, q) || matchName(x.target, q))
      .slice()
      .sort((a, b) => a.reviewer.localeCompare(b.reviewer, 'fa') || a.target.localeCompare(b.target, 'fa'));
    tabContent = (
      <div>
        <p className="sub">
          {fa(list.length)} مورد نظر ثبت‌نشده {q ? `از ${fa(result.pending.length)} مورد کل` : ''}.
        </p>
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>ارزیاب</th>
                <th>فرد</th>
                <th>نوع رابطه</th>
              </tr>
            </thead>
            <tbody>
              {list.length ? (
                list.map((x, i) => (
                  <tr key={i}>
                    <td className="nm">{x.reviewer}</td>
                    <td className="nm">{x.target}</td>
                    <td>{x.role}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={3} className="empty">
                    همهٔ ارزیابی‌ها ثبت شده است.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  } else if (tab === 'reviewers') {
    const list = result.reviewers.filter((r) => matchName(r.name, q));
    tabContent =
      list.length === 0 ? (
        <div className="panel empty">موردی پیدا نشد.</div>
      ) : (
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>ارزیاب</th>
                <th className="num">تخصیص</th>
                <th className="num">ثبت‌شده</th>
                <th className="num">باقی‌مانده</th>
                <th className="num">درصد</th>
                <th className="num">میانگین نمرهٔ داده‌شده</th>
                <th className="num">انحراف از میانگین سازمان</th>
                <th>سبک</th>
              </tr>
            </thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id}>
                  <td className="nm">{r.name}</td>
                  <td className="num">{fa(r.assigned)}</td>
                  <td className="num">{fa(r.done)}</td>
                  <td className="num">{r.missing ? <span className="tag t-lo">{fa(r.missing)}</span> : '—'}</td>
                  <td className="num">
                    {pctFrac(r.pct)}
                    <div className="bar-track" style={{ width: 70, margin: '4px auto 0' }}>
                      <div className="bar-fill" style={{ width: `${(r.pct * 100).toFixed(0)}%` }} />
                    </div>
                  </td>
                  <td className="num">{pct(r.avg)}</td>
                  <td className="num">{r.dev === null ? '—' : `${r.dev > 0 ? '+' : '−'}${num(Math.abs(r.dev), 0)}`}</td>
                  <td>
                    <span className={`tag ${REVIEWER_STYLE_CLASS[r.style] || 't-mute'}`}>{r.style}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  } else {
    const o = result.thresholds;
    tabContent = (
      <div className="grid2">
        <div className="panel">
          <h3>تگ‌ها چطور تعیین می‌شوند</h3>
          <p>همهٔ آستانه‌ها بر حسب درصد هستند و نسبت به میانگین واقعی سازمان ({pct(st.pop)}) تنظیم شده‌اند، نه وسط مقیاس.</p>
          <ul style={{ margin: 0, paddingInlineStart: 18, fontSize: 12.5 }}>
            <li className="mb8">
              <span className={`tag ${TAG_CLASS[TAGS.HIGH]}`}>{TAGS.HIGH}</span> دست‌کم {fa(o.minVotes)} نظر، نمرهٔ نهایی ≥{' '}
              {pct(o.hiMean)} و کمینهٔ نمره ≥ {pct(o.hiMin)} — یعنی همهٔ ارزیاب‌ها یکی از دو گزینهٔ بالای فرم خود را داده‌اند و
              هیچ گزینهٔ میانی وجود ندارد.
            </li>
            <li className="mb8">
              <span className={`tag ${TAG_CLASS[TAGS.LOW]}`}>{TAGS.LOW}</span> دست‌کم {fa(o.minVotes)} نظر و بالاترین نمرهٔ
              دریافتی ≤ {pct(o.loMaxScore)} — یعنی همهٔ ارزیاب‌ها یکی از دو گزینهٔ پایین فرم خود را داده‌اند.
            </li>
            <li className="mb8">
              <span className={`tag ${TAG_CLASS[TAGS.DIFF]}`}>{TAGS.DIFF}</span> دامنهٔ نمره‌ها ≥ {fa(o.totalRange)} واحد
              درصد، یا فاصلهٔ نمرهٔ مدیر با میانگین ذی‌نفعان ≥ {fa(o.gapMgrStk)} واحد، یا پراکندگی بین خود ذی‌نفعان ≥{' '}
              {fa(o.stkRange)} واحد.
            </li>
            <li className="mb8">
              <span className={`tag ${TAG_CLASS[TAGS.OK]}`}>{TAGS.OK}</span> دست‌کم {fa(o.minVotes)} نظر و هیچ‌کدام از شرایط
              بالا برقرار نیست.
            </li>
            <li className="mb8">
              <span className={`tag ${TAG_CLASS[TAGS.THIN]}`}>{TAGS.THIN}</span> کمتر از {fa(o.minVotes)} نظر ثبت شده؛
              تشخیص الگو ممکن نیست.
            </li>
            <li>
              <span className={`tag ${TAG_CLASS[TAGS.NONE]}`}>{TAGS.NONE}</span> هیچ نظری ثبت نشده است.
            </li>
          </ul>
          <p className="mt8">
            این تگ‌ها فقط الگوی آماری را نشان می‌دهند، نه قضاوت دربارهٔ افراد. با تعداد کم نظر برای هر نفر، تگ‌ها نقطهٔ شروع
            گفت‌وگو هستند، نه مبنای تصمیم.
          </p>
        </div>

        <div className="panel">
          <h3>نمرهٔ نهایی چطور حساب می‌شود</h3>
          <p>
            میانگین درصد ذی‌نفعان با وزن {fa(o.wStk)} در کنار درصد مدیر مستقیم با وزن {fa(o.wMgr)} ترکیب می‌شود:
          </p>
          <p style={{ fontVariantNumeric: 'tabular-nums', background: 'var(--surface-2)', borderRadius: 8, padding: '8px 12px' }}>
            نمرهٔ نهایی (٪) = (درصد مدیر × {fa(o.wMgr)}) + (میانگین درصد ذی‌نفعان × {fa(o.wStk)})
          </p>
          <p>اگر برای فردی هیچ ذی‌نفعی نظر نداده باشد، وزن درصد مدیر ۱ می‌شود؛ و اگر مدیر نظر نداده باشد، وزن میانگین ذی‌نفعان ۱ می‌شود.</p>
          <h3 className="mt14">تعیین‌تکلیف نمرهٔ نهایی</h3>
          <p>در ستون «وضعیت نمرهٔ نهایی» جدول «تحلیل و تگ‌ها»، برای هر نفر یکی از این حالت‌ها را انتخاب کنید:</p>
          <ul style={{ margin: 0, paddingInlineStart: 18, fontSize: 12.5 }}>
            <li className="mb8">
              <b>{DECISION_LABEL.APPROVED_MANAGER}</b> — همان نمرهٔ وزنی به‌عنوان نمرهٔ نهایی ثبت می‌شود.
            </li>
            <li className="mb8">
              <b>{DECISION_LABEL.APPROVED_CALIBRATION}</b> — همان نمرهٔ وزنی، ولی با مهر جلسهٔ کالیبراسیون.
            </li>
            <li>
              <b>{DECISION_LABEL.CHANGED}</b> — کادر عددی باز می‌شود تا درصد تأییدشدهٔ جلسه (۰ تا ۱۰۰) را دستی وارد کنید؛
              همان عدد به‌عنوان نمرهٔ نهایی تأییدشده ثبت می‌شود.
            </li>
          </ul>
        </div>

        <div className="panel">
          <h3>تب «توزیع نمرهٔ نهایی» را چطور بخوانیم</h3>
          <p>
            این تب نشان می‌دهد نمرهٔ نهایی افراد چطور روی مقیاس درصدی پخش شده است. هر ستون یک بازهٔ ده‌درصدی است و ارتفاعش
            تعداد افرادِ آن بازه؛ نوار روشنِ پشت ستون‌ها نیمهٔ میانی افراد (چارک اول تا سوم) است و خط ضخیم میانگین و خط نازک
            میانه را نشان می‌دهد.
          </p>
          <ul style={{ margin: 0, paddingInlineStart: 18, fontSize: 12.5 }}>
            <li className="mb8">
              <b>انحراف معیار</b> — هرچه کوچک‌تر، نمرات فشرده‌تر. زیر ۱۱ واحد درصد یعنی نمره عملاً بین افراد تفاوتی نمی‌گذارد و
              برای تصمیم‌های ارتقا و پاداش قابل اتکا نیست.
            </li>
            <li className="mb8">
              <b>چولگی</b> — اگر توده نمرات بالا باشد و دم توزیع به پایین کشیده شود، یعنی اکثریت نمرهٔ بالا گرفته‌اند و فقط چند
              نفر متمایز پایین‌اند (و برعکس).
            </li>
            <li className="mb8">
              <b>تورم نمره</b> — وقتی ۶۰٪ یا بیشتر افراد نمرهٔ ۷۵٪ و بالاتر گرفته باشند، هشدار داده می‌شود؛ بهتر است در جلسه،
              افراد هم‌نقش را نسبت به هم رتبه‌بندی کنید، نه با عدد مطلق.
            </li>
            <li className="mb8">
              <b>باندهای عملکردی</b> — همان توزیع، این بار در پنج سطح: برجسته (۹۰٪+)، بالاتر از انتظار (۷۵ تا ۹۰٪)، مطابق
              انتظار (۵۰ تا ۷۵٪)، نیازمند بهبود (۳۰ تا ۵۰٪) و نیازمند اقدام (زیر ۳۰٪).
            </li>
            <li>
              <b>محاسبه‌شده / تأییدشده</b> — کلید بالای نمودار بین خروجی فرمول و نتیجهٔ جلسهٔ کالیبراسیون جابه‌جا می‌شود تا
              ببینید جلسه چقدر توزیع را تغییر داده است.
            </li>
          </ul>
        </div>

        <div className="panel">
          <h3>تحلیل متن توضیحات</h3>
          <p>
            بار متن با فهرست واژگان فارسیِ بازخورد کاری سنجیده می‌شود: عبارت‌های چندکلمه‌ای («نیاز به بهبود»، «به موقع») اول
            تطبیق داده و از متن حذف می‌شوند، بعد واژه‌های تکی با در نظر گرفتن نفی («دقیق نبود») شمرده می‌شوند.
          </p>
          <ul style={{ margin: 0, paddingInlineStart: 18, fontSize: 12.5 }}>
            <li className="mb8">
              <b>مثبت</b> — واژهٔ منفی ندارد یا دست‌کم دو واژه بیشتر مثبت دارد
            </li>
            <li className="mb8">
              <b>منفی</b> — واژهٔ مثبت ندارد یا دست‌کم دو واژه بیشتر منفی دارد
            </li>
            <li className="mb8">
              <b>دوسویه</b> — هر دو بار در متن هست و هیچ‌کدام غالب نیست
            </li>
            <li>
              <b>خنثی</b> — هیچ واژهٔ شاخصی در متن پیدا نشد
            </li>
          </ul>
          <p className="mt8">
            <span className={`tag ${TAG_CLASS[TAGS.CONFLICT]}`}>{TAGS.CONFLICT}</span> وقتی می‌خورد که نمرهٔ {pct(o.conflictHigh)}{' '}
            یا بالاتر با متنی با بار منفی همراه شود، یا نمرهٔ {pct(o.conflictLow)} و پایین‌تر با متنی با بار مثبت.
          </p>
          <p className="mt8">این سنجش واژگانی است، نه درک معنا؛ طعنه، شرط و جملهٔ پیچیده را اشتباه می‌فهمد. عدد بار متن را همیشه در کنار متن اصلی بخوانید، نه به‌جای آن.</p>
        </div>

        <div className="panel" style={{ gridColumn: '1 / -1' }}>
          <h3>تبدیل پاسخ به نمره</h3>
          <p>
            هر نقش مقیاس امتیازدهی خودش را دارد و طول مقیاس‌ها برابر نیست؛ گزینه‌ها را نمی‌توان مستقیم با هم جمع کرد. برای هر
            گزینه درصدِ معادلش از پیش تعیین شده و ترکیب وزنی روی همین درصدها انجام می‌شود:
          </p>
          <div className="grid3">
            {SCALE_KEYS.map((k) => {
              const sc = SCALES[k];
              return (
                <div key={k}>
                  <h3 style={{ marginTop: 0 }}>
                    {sc.label} — {fa(sc.max)} گزینه
                  </h3>
                  <dl className="an-kv">
                    {sc.levels.map((L) => (
                      <Fragment key={L.level}>
                        <dt>{pct(L.pct)}</dt>
                        <dd>{L.text}</dd>
                      </Fragment>
                    ))}
                  </dl>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="content">
      <div className="pagehead">
        <div>
          <h1>داشبورد تحلیلی</h1>
          <p className="sub">
            {cycle.title} — {CYCLE_STATUS_LABEL[cycle.status]} ·{' '}
            <span className={`tag ${anonymous ? 't-mute' : 't-brand'}`}>
              {anonymous ? 'حالت ناشناس — نام ارزیاب پنهان است' : 'حالت با نام — نام ارزیاب نمایش داده می‌شود'}
            </span>
          </p>
        </div>
        <div className="acts">
          <Link href={`/admin/cycles/${cycle.id}`} className="btn ghost sm">
            تنظیمات این دوره
          </Link>
        </div>
      </div>

      <form method="GET" className="filters">
        <span className="flabel">دوره</span>
        <select name="cycle" className="select" defaultValue={cycleId} style={{ maxWidth: 260 }} aria-label="انتخاب دوره">
          {cycles.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title} — {CYCLE_STATUS_LABEL[c.status]}
            </option>
          ))}
        </select>
        <input type="hidden" name="tab" value={tab} />
        <button type="submit" className="btn primary sm">
          نمایش این دوره
        </button>
      </form>

      <div className="filters">
        <span className="flabel">تگ</span>
        <TagChips chips={chips} />
        <span className="sep" />
        <form method="GET" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', flex: 1 }}>
          <input type="hidden" name="cycle" value={cycleId} />
          <input type="hidden" name="tab" value={tab} />
          {tagFilter ? <input type="hidden" name="tag" value={tagFilter} /> : null}
          <input type="search" name="q" defaultValue={q} className="search" placeholder="جست‌وجوی نام…" aria-label="جست‌وجوی نام" />
          <button type="submit" className="btn sm">
            جست‌وجو
          </button>
          {tagFilter || q ? (
            <Link href={buildHref({ cycle: cycleId, tab })} className="btn ghost sm">
              پاک‌کردن فیلتر
            </Link>
          ) : null}
        </form>
      </div>

      <div className="kpis mt14">
        <div className="kpi">
          <div className="k">همکاران</div>
          <div className="v">{fa(st.people)}</div>
          <div className="s">{fa(st.comments)} نظر ثبت‌شده</div>
        </div>
        <div className="kpi">
          <div className="k">تکمیل ارزیابی‌ها</div>
          <div className="v">{pctFrac(st.pct)}</div>
          <div className="s">
            {fa(st.totalDone)} از {fa(st.totalAssigned)}
          </div>
          <div className="bar-track">
            <div className="bar-fill" style={{ width: `${(st.pct * 100).toFixed(1)}%` }} />
          </div>
        </div>
        {st.withText ? (
          <div className="kpi">
            <div className="k">پوشش توضیحات</div>
            <div className="v">{pctFrac(st.withText / st.comments)}</div>
            <div className="s">
              {fa(st.withText)} نظر از {fa(st.comments)} متن دارد
            </div>
            <div className="bar-track">
              <div className="bar-fill" style={{ width: `${((st.withText / st.comments) * 100).toFixed(1)}%` }} />
            </div>
          </div>
        ) : (
          <div className="kpi">
            <div className="k">میانگین نمرهٔ سازمان</div>
            <div className="v">{pct(st.pop)}</div>
            <div className="s">میانگین درصد تک‌تک نظرها</div>
          </div>
        )}
        <div className={`kpi${st.totalAssigned - st.totalDone > 0 ? ' alert' : ''}`}>
          <div className="k">نظرهای ثبت‌نشده</div>
          <div className="v">{fa(st.totalAssigned - st.totalDone)}</div>
          <div className="s">{fa(result.pending.length)} مورد در انتظار</div>
        </div>
        <div className={`kpi${flagged > 0 ? ' alert' : ''}`}>
          <div className="k">موارد مشکوک</div>
          <div className="v">{fa(flagged)}</div>
          <div className="s">نیازمند بررسی انسانی</div>
        </div>
      </div>

      <div className="charts">
        <div className="panel">
          <h3>توزیع نمرهٔ تک‌تک نظرها</h3>
          <p className="hint">{fa(st.comments)} نظر، هرکدام به درصدِ مقیاس فرم خودش.</p>
          <div className="dist">
            {BANDS.map((b) => {
              const n = st.dist[b.key] || 0;
              const h = Math.max(2, (n / distMax) * 88);
              return (
                <div className="col" key={b.key}>
                  <div className="n">{fa(n)}</div>
                  <div className={`bar b${BAND_NO[b.key]}`} style={{ height: `${h}%` }} title={`${b.label} (${b.range}) — ${fa(n)} نظر`} />
                  <div className="lbl">{b.range}</div>
                </div>
              );
            })}
          </div>
          <div className="avg-line">
            <span>میانگین سازمان: {pct(st.pop)}</span>
            <span>
              پرتکرارترین باند: {modalBand.label} ({pctFrac((st.dist[modalBand.key] || 0) / Math.max(1, st.comments))} از کل)
            </span>
          </div>
        </div>
        <div className="panel">
          <h3>تگ‌های تشخیص‌داده‌شده</h3>
          <p className="hint">هر همکار می‌تواند بیش از یک تگ بگیرد.</p>
          <div className="tagbars">
            {TAG_ORDER.map((t) => {
              const n = st.tagCount[t] || 0;
              const total = Math.max(1, st.people);
              return (
                <div className="tagbar" key={t}>
                  <span className="t">{t}</span>
                  <span className="track">
                    <span className="fill" style={{ width: `${((n / total) * 100).toFixed(1)}%`, background: `var(${TAG_VAR[t]})` }} />
                  </span>
                  <span className="c">{fa(n)}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <nav className="tabs" role="tablist">
        {TABS.map((t) => {
          const c = tabCount(t.key);
          return (
            <Link
              key={t.key}
              href={buildHref({ cycle: cycleId, tab: t.key, tag: tagFilter || undefined, q: q || undefined })}
              className="tab"
              aria-current={tab === t.key ? 'page' : undefined}
            >
              {t.label}
              {c !== null ? <span className="cnt"> {fa(c)}</span> : null}
            </Link>
          );
        })}
      </nav>

      <div className="tabpanel">{tabContent}</div>
    </div>
  );
}
