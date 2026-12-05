import Link from 'next/link';
import { notFound } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { employees } from '@/db/schema';
import { BANDS, LEAN_LABEL, bandOf, type Cell } from '@/lib/analytics';
import { analyzeCycle, defaultCycleId, listCycles } from '@/lib/analytics/load';
import { DECISION_LABEL, LEAN_CLASS, RELATION_LABEL, TAG_CLASS, fa, jDate, num, pct } from '@/lib/format';

export const dynamic = 'force-dynamic';

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || '';

/** نام ارزیاب یا فقط نقش او، بسته به تنظیم محرمانگی دوره */
function reviewerLabel(cell: Cell, anonymous: boolean) {
  return anonymous ? cell.role : `${cell.name} — ${cell.role}`;
}

export default async function PersonReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Search>;
}) {
  const { id } = await params;
  const sp = await searchParams;

  const [employee] = await getDb().select().from(employees).where(eq(employees.id, id));
  if (!employee) notFound();

  const cycles = await listCycles();
  const cycleId = one(sp.cycle) || (await defaultCycleId()) || '';
  const analysis = cycleId ? await analyzeCycle(cycleId) : null;
  const person = analysis?.result.people.find((p) => p.id === id) ?? null;
  const anonymous = analysis?.cycle.anonymity === 'ANONYMOUS';

  /* پاسخ‌های تشریحی، گروه‌بندی‌شده بر اساس متن سوال:
     همان چیزی که کاربر در بخش «نقاط قوت» و «زمینه‌های بهبود» انتظار دارد،
     ولی به‌جای هاردکد، از روی سوال‌های واقعی همین دوره ساخته می‌شود. */
  const byQuestion = new Map<string, { reviewer: string; value: string }[]>();
  (person?.cells ?? [])
    .filter((c) => c.state === 'done')
    .forEach((c) => {
      c.answers.forEach((a) => {
        const cur = byQuestion.get(a.question) || [];
        cur.push({ reviewer: reviewerLabel(c, anonymous), value: a.value });
        byQuestion.set(a.question, cur);
      });
    });

  const cycleHref = (cid: string) => `/admin/reports/${id}?cycle=${cid}`;

  return (
    <>
      <div className="topbar">
        <div style={{ minWidth: 0 }}>
          <span className="crumb">
            <Link href={`/admin/reports?cycle=${cycleId}`}>گزارش‌ها</Link> / گزارش فردی
          </span>
          <h1 className="display">گزارش تجربه همکاری {employee.fullName}</h1>
        </div>
        <div className="acts">
          <form method="get">
            <select
              className="select"
              name="cycle"
              defaultValue={cycleId}
              style={{ width: 180 }}
              // انتخاب دوره با ارسال فرم انجام می‌شود تا صفحه بدون جاوااسکریپت هم کار کند
            >
              {cycles.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
            <button className="btn" type="submit" style={{ marginInlineStart: 6 }}>
              نمایش دوره
            </button>
          </form>
        </div>
      </div>

      <div className="content">
        <div className="panel mb14">
          <div className="row">
            <div>
              <h3>{employee.fullName}</h3>
              <p className="hint" style={{ margin: 0 }}>
                {[employee.position, employee.personnelCode ? `کد پرسنلی ${fa(employee.personnelCode)}` : null]
                  .filter(Boolean)
                  .join(' — ') || 'بدون سمت ثبت‌شده'}
              </p>
            </div>
            <div className="spacer" />
            <div className="row">
              {cycles.map((c) => (
                <Link
                  key={c.id}
                  href={cycleHref(c.id)}
                  className={'chip' + (c.id === cycleId ? ' on' : '')}
                >
                  {c.title}
                </Link>
              ))}
            </div>
          </div>
        </div>

        {!person ? (
          <div className="panel">
            <p className="empty">
              برای {employee.fullName} در این دوره ارزیابی‌ای تعریف نشده است. برای دیدن گزارش، دورهٔ
              دیگری را انتخاب کنید یا از بخش «تخصیص ارزیاب‌ها» برای او تخصیص بسازید.
            </p>
          </div>
        ) : (
          <>
            {/* ---------- شاخص‌ها ---------- */}
            <div className="kpis">
              <div className="kpi">
                <div className="k">نمرهٔ نهایی</div>
                <div className="v" style={{ color: 'var(--brand)' }}>
                  {pct(person.final)}
                </div>
                <div className="s">
                  {person.final === null ? 'هنوز نمره‌ای ثبت نشده' : bandOf(person.final).label}
                </div>
              </div>
              <div className="kpi">
                <div className="k">میانگین سادهٔ نظرها</div>
                <div className="v">{pct(person.avg)}</div>
                <div className="s">
                  از {fa(person.n)} نظر نمره‌دار — میانگین سازمان {pct(analysis?.result.stats.pop ?? null)}
                </div>
              </div>
              <div className="kpi">
                <div className="k">نمرهٔ مدیر مستقیم</div>
                <div className="v">{pct(person.mgrScore)}</div>
                <div className="s">وزن {num(person.wMgrUsed, 2)}</div>
              </div>
              <div className="kpi">
                <div className="k">میانگین ذی‌نفعان</div>
                <div className="v">{pct(person.stkMean)}</div>
                <div className="s">
                  {fa(person.stkScores.length)} ذی‌نفع — وزن {num(person.wStkUsed, 2)}
                </div>
              </div>
              <div className={'kpi' + (person.missing ? ' alert' : '')}>
                <div className="k">تکمیل ارزیابی‌ها</div>
                <div className="v">
                  {fa(person.done)}/{fa(person.assigned)}
                </div>
                <div className="s">
                  {person.missing ? `${fa(person.missing)} ارزیاب هنوز نظر نداده‌اند` : 'همهٔ ارزیاب‌ها نظر داده‌اند'}
                </div>
              </div>
            </div>

            {/* ---------- تگ و توضیح ---------- */}
            <div className="panel mt14">
              <div className="row mb8">
                {person.tags.map((t) => (
                  <span key={t} className={'tag ' + (TAG_CLASS[t] || 't-mute')}>
                    {t}
                  </span>
                ))}
                <div className="spacer" />
                <span className="small muted">
                  وضعیت تصمیم: {DECISION_LABEL[person.decision?.status ?? 'NONE']}
                  {person.approved !== null ? ` — نمرهٔ تأییدشده ${pct(person.approved)}` : ''}
                </span>
              </div>
              <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.95, color: 'var(--ink-2)' }}>
                {person.why}
              </p>
            </div>

            {/* ---------- توزیع امتیازها ---------- */}
            <div className="charts">
              <div className="panel">
                <h3>امتیاز هر ارزیاب</h3>
                <p className="hint">
                  همهٔ نمره‌ها روی مقیاس درصدی مشترک آمده‌اند تا با هم قابل مقایسه باشند.
                </p>
                {person.cells.filter((c) => c.state === 'done' && c.score !== null).length === 0 ? (
                  <p className="empty">هنوز نمره‌ای برای این همکار ثبت نشده است.</p>
                ) : (
                  person.cells
                    .filter((c) => c.state === 'done' && c.score !== null)
                    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
                    .map((c, i) => (
                      <div className="tagbar" key={i} style={{ marginBottom: 8 }}>
                        <span className="t">{reviewerLabel(c, anonymous)}</span>
                        <span className="track">
                          <span
                            className="fill"
                            style={{
                              width: `${Math.max(2, c.score ?? 0)}%`,
                              background:
                                (c.score ?? 0) >= 75
                                  ? 'var(--brand-2)'
                                  : (c.score ?? 0) >= 50
                                    ? 'var(--brand)'
                                    : 'var(--lo)',
                            }}
                          />
                        </span>
                        <span className="c">{pct(c.score)}</span>
                      </div>
                    ))
                )}
                <div className="avg-line">
                  <span>کمینه {pct(person.min)}</span>
                  <span>دامنه {person.range === null ? '—' : fa(Math.round(person.range)) + ' واحد'}</span>
                  <span>بیشینه {pct(person.max)}</span>
                </div>
              </div>

              <div className="panel">
                <h3>جایگاه در باندهای عملکردی</h3>
                <p className="hint">باند نمرهٔ نهایی این همکار در مقایسه با باندهای سازمان</p>
                {BANDS.map((b) => {
                  const here = person.final !== null && person.final >= b.lo && person.final < b.hi;
                  return (
                    <div className={'bandrow' + (b.key === 'b1' || b.key === 'b2' ? ' lowband' : '')} key={b.key}>
                      <span className="t">
                        {b.label}
                        <small>{b.hint}</small>
                      </span>
                      <span className="r">{b.range}</span>
                      <span className="track">
                        <span className="fill" style={{ width: here ? '100%' : '0%' }} />
                      </span>
                      <span className="c">{here ? 'جایگاه او' : ''}</span>
                    </div>
                  );
                })}
                {person.self ? (
                  <div className="notice plain">
                    خودارزیابی: {pct(person.self.score)}
                    {person.gapSelf !== null
                      ? ` — ${fa(Math.abs(Math.round(person.gapSelf)))} واحد درصد ${person.gapSelf > 0 ? 'بالاتر از' : 'پایین‌تر از'} نمرهٔ نهایی`
                      : ''}
                  </div>
                ) : null}
              </div>
            </div>

            {/* ---------- نقاط قوت و زمینه‌های بهبود ---------- */}
            {byQuestion.size ? (
              <div className="grid2 mt14">
                {Array.from(byQuestion.entries()).map(([question, items]) => (
                  <div className="panel" key={question}>
                    <h3>{question}</h3>
                    <p className="hint">{fa(items.length)} پاسخ ثبت‌شده</p>
                    {items.map((it, i) => (
                      <div className="cmtbox" key={i}>
                        <div className="small muted" style={{ marginBottom: 3 }}>
                          {it.reviewer}
                        </div>
                        {it.value}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            ) : null}

            {/* ---------- همهٔ نظرها ---------- */}
            <div className="panel mt14">
              <h3>همهٔ نظرهای ثبت‌شده</h3>
              <p className="hint">
                {anonymous
                  ? 'تنظیم محرمانگی این دوره «بی‌نام» است؛ در گزارش‌های خارج از پنل مدیریت فقط نوع رابطه دیده می‌شود.'
                  : 'تنظیم محرمانگی این دوره «با نام» است؛ نام ارزیاب در گزارش‌ها نمایش داده می‌شود.'}
              </p>
              <div className="tablewrap" style={{ maxHeight: 'none' }}>
                <table>
                  <thead>
                    <tr>
                      <th>ارزیاب</th>
                      <th>نوع رابطه</th>
                      <th className="num">امتیاز</th>
                      <th>متن نظر</th>
                      <th>تاریخ ثبت</th>
                    </tr>
                  </thead>
                  <tbody>
                    {person.cells.map((c, i) => (
                      <tr key={i} className={c.conflict ? 'rowconf' : undefined}>
                        <td className="nm">
                          {anonymous ? <span className="muted">بی‌نام</span> : c.name}
                        </td>
                        <td className="nowrap small">{c.role}</td>
                        <td className="num">
                          {c.state === 'missing' ? (
                            <span className="tag t-lo">ثبت نشده</span>
                          ) : c.score === null ? (
                            <span className="tag t-mute">بدون نمره</span>
                          ) : (
                            pct(c.score)
                          )}
                        </td>
                        <td>
                          {c.comment ? (
                            <>
                              {c.sent ? (
                                <span className={'lean ' + (LEAN_CLASS[c.sent.lean] || 'ln-neu')}>
                                  {LEAN_LABEL[c.sent.lean]}
                                  {c.conflict ? ' ⚠' : ''}
                                </span>
                              ) : null}
                              <div className="qt3">{c.comment}</div>
                            </>
                          ) : (
                            <span className="muted small">—</span>
                          )}
                        </td>
                        <td className="nowrap small">{c.dates[0] ? jDate(c.dates[0]) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {person.extras.length ? (
                <div className="notice" style={{ marginTop: 12 }}>
                  {fa(person.extras.length)} نظر خارج از فهرست ارزیاب‌های تعیین‌شده برای این همکار ثبت
                  شده است: {person.extras.map((e) => (anonymous ? 'ارزیاب دیگر' : e.reviewer)).join('، ')}
                </div>
              ) : null}
            </div>
          </>
        )}
      </div>
    </>
  );
}
