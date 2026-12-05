import Link from 'next/link';
import { BANDS, TAG_ORDER, bandOf, normText } from '@/lib/analytics';
import { analyzeCycle, defaultCycleId, listCycles } from '@/lib/analytics/load';
import { DECISION_LABEL, TAG_CLASS, fa, pct } from '@/lib/format';

export const dynamic = 'force-dynamic';

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || '';

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const cycles = await listCycles();
  const cycleId = one(sp.cycle) || (await defaultCycleId()) || '';
  const q = one(sp.q).trim();

  if (!cycleId) {
    return (
      <>
        <div className="topbar">
          <div>
            <span className="crumb">گزارش‌ها</span>
            <h1 className="display">گزارش فردی</h1>
          </div>
        </div>
        <div className="content">
          <div className="panel">
            <p className="empty">
              هنوز دوره‌ای تعریف نشده است. ابتدا از بخش «دوره‌های ارزیابی» یک دوره بسازید.
            </p>
          </div>
        </div>
      </>
    );
  }

  const analysis = await analyzeCycle(cycleId);
  const people = (analysis?.result.people ?? []).filter(
    (p) => !q || normText(p.name).includes(normText(q)),
  );

  return (
    <>
      <div className="topbar">
        <div>
          <span className="crumb">گزارش‌ها</span>
          <h1 className="display">گزارش تجربه همکاری</h1>
        </div>
        <div className="acts">
          <a className="btn" href={`/api/admin/export?kind=summary&cycle=${cycleId}`}>
            خروجی اکسل خلاصهٔ افراد
          </a>
        </div>
      </div>

      <div className="content">
        <form className="filters" method="get">
          <span className="flabel">دوره</span>
          <select className="select" name="cycle" defaultValue={cycleId} style={{ width: 200 }}>
            {cycles.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
          <span className="sep" />
          <input className="search" name="q" defaultValue={q} placeholder="جست‌وجوی نام همکار…" />
          <button className="btn primary" type="submit">
            نمایش
          </button>
        </form>

        <p className="sub">
          برای دیدن گزارش کامل هر همکار — شامل نمره‌ها، نقاط قوت، زمینه‌های بهبود و متن همهٔ
          نظرها — روی نام او بزنید.
        </p>

        {people.length === 0 ? (
          <div className="panel">
            <p className="empty">همکاری با این نام در این دوره پیدا نشد.</p>
          </div>
        ) : (
          <div className="tablewrap">
            <table>
              <thead>
                <tr>
                  <th>نام همکار</th>
                  <th>واحد سازمانی</th>
                  <th className="num">نمرهٔ مدیر</th>
                  <th className="num">میانگین ذی‌نفعان</th>
                  <th className="num">نمرهٔ نهایی</th>
                  <th>باند عملکردی</th>
                  <th>تگ‌ها</th>
                  <th className="num">ارزیاب‌ها</th>
                  <th>وضعیت تصمیم</th>
                </tr>
              </thead>
              <tbody>
                {people
                  .slice()
                  .sort(
                    (a, b) =>
                      TAG_ORDER.indexOf(a.tag) - TAG_ORDER.indexOf(b.tag) ||
                      (b.final ?? -1) - (a.final ?? -1),
                  )
                  .map((p) => (
                    <tr key={p.id}>
                      <td className="nm">
                        <Link href={`/admin/reports/${p.id}?cycle=${cycleId}`}>{p.name}</Link>
                        {p.position ? <span className="rev">{p.position}</span> : null}
                      </td>
                      <td className="small">{p.orgUnit ?? '—'}</td>
                      <td className="num">{pct(p.mgrScore)}</td>
                      <td className="num">{pct(p.stkMean)}</td>
                      <td className="num">
                        <b style={{ color: 'var(--brand)' }}>{pct(p.final)}</b>
                      </td>
                      <td className="small nowrap">
                        {p.final === null ? '—' : bandOf(p.final).label}
                      </td>
                      <td>
                        {p.tags.map((t) => (
                          <span key={t} className={'tag ' + (TAG_CLASS[t] || 't-mute')} style={{ marginInlineEnd: 4 }}>
                            {t}
                          </span>
                        ))}
                      </td>
                      <td className="num">
                        {fa(p.done)} از {fa(p.assigned)}
                      </td>
                      <td className="small nowrap">
                        {DECISION_LABEL[p.decision?.status ?? 'NONE']}
                        {p.approved !== null ? <span className="rev">{pct(p.approved)}</span> : null}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="panel mt14">
          <h3>باندهای عملکردی</h3>
          <p className="hint">مبنای دسته‌بندی نمرهٔ نهایی در همهٔ گزارش‌ها</p>
          <div className="row">
            {BANDS.map((b) => (
              <span key={b.key} className="tag t-mute" style={{ marginInlineEnd: 6 }}>
                {b.label} — {b.range}
              </span>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
