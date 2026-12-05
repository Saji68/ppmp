import Link from 'next/link';
import { and, count, desc, eq, gte, ilike, isNull, lte, or, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb } from '@/db';
import {
  employees,
  evaluationCycles,
  evaluations,
  orgUnits,
} from '@/db/schema';
import { listCycles } from '@/lib/analytics/load';
import { LEAN_LABEL, sentiment } from '@/lib/analytics/sentiment';
import DeleteEvaluationButton from '@/components/admin/analytics/DeleteEvaluationButton';
import { LEAN_CLASS, RELATION_LABEL, SOURCE_LABEL, fa, jDateTime, pct } from '@/lib/format';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 25;

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || '';

export default async function EvaluationsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const cycleId = one(sp.cycle);
  const type = one(sp.type);
  const source = one(sp.source);
  const q = one(sp.q).trim();
  const minScore = one(sp.min);
  const maxScore = one(sp.max);
  const page = Math.max(1, Number(one(sp.page) || '1') || 1);

  const cycles = await listCycles();
  const evaluator = alias(employees, 'evaluator');
  const target = alias(employees, 'target');
  const targetUnit = alias(orgUnits, 'target_unit');

  const filters: SQL[] = [isNull(evaluations.supersededAt)];
  if (cycleId) filters.push(eq(evaluations.cycleId, cycleId));
  if (type) filters.push(eq(evaluations.type, type as 'MANAGER'));
  if (source) filters.push(eq(evaluations.source, source as 'FORM'));
  if (minScore) filters.push(gte(evaluations.score, Number(minScore)));
  if (maxScore) filters.push(lte(evaluations.score, Number(maxScore)));
  if (q) {
    const like = `%${q}%`;
    const cond = or(
      ilike(evaluator.fullName, like),
      ilike(target.fullName, like),
      ilike(evaluations.comment, like),
    );
    if (cond) filters.push(cond);
  }
  const where = and(...filters);

  const [{ total }] = await getDb()
    .select({ total: count() })
    .from(evaluations)
    .innerJoin(evaluator, eq(evaluator.id, evaluations.evaluatorId))
    .innerJoin(target, eq(target.id, evaluations.targetId))
    .where(where);

  const rows = await getDb()
    .select({
      id: evaluations.id,
      score: evaluations.score,
      scoreLevel: evaluations.scoreLevel,
      scoreMax: evaluations.scoreMax,
      comment: evaluations.comment,
      type: evaluations.type,
      source: evaluations.source,
      submittedAt: evaluations.submittedAt,
      externalKey: evaluations.externalKey,
      cycleTitle: evaluationCycles.title,
      anonymity: evaluationCycles.anonymity,
      evaluatorName: evaluator.fullName,
      targetId: target.id,
      targetName: target.fullName,
      targetUnit: targetUnit.name,
    })
    .from(evaluations)
    .innerJoin(evaluator, eq(evaluator.id, evaluations.evaluatorId))
    .innerJoin(target, eq(target.id, evaluations.targetId))
    .innerJoin(evaluationCycles, eq(evaluationCycles.id, evaluations.cycleId))
    .leftJoin(targetUnit, eq(targetUnit.id, target.orgUnitId))
    .where(where)
    .orderBy(desc(evaluations.submittedAt))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const href = (patch: Record<string, string>) => {
    const usp = new URLSearchParams();
    const base: Record<string, string> = { cycle: cycleId, type, source, q, min: minScore, max: maxScore };
    Object.entries({ ...base, ...patch }).forEach(([k, v]) => {
      if (v) usp.set(k, v);
    });
    const s = usp.toString();
    return `/admin/evaluations${s ? `?${s}` : ''}`;
  };

  return (
    <>
      <div className="topbar">
        <div>
          <span className="crumb">نظرها</span>
          <h1 className="display">نظرهای ثبت‌شده</h1>
        </div>
        <div className="acts">
          <a className="btn" href={`/api/admin/export?kind=evaluations${cycleId ? `&cycle=${cycleId}` : ''}`}>
            خروجی اکسل
          </a>
        </div>
      </div>

      <div className="content">
        <form className="filters" method="get">
          <span className="flabel">دوره</span>
          <select className="select" name="cycle" defaultValue={cycleId} style={{ width: 180 }}>
            <option value="">همهٔ دوره‌ها</option>
            {cycles.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>

          <span className="sep" />
          <span className="flabel">نوع رابطه</span>
          <select className="select" name="type" defaultValue={type} style={{ width: 140 }}>
            <option value="">همه</option>
            {Object.entries(RELATION_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>

          <span className="flabel">منبع</span>
          <select className="select" name="source" defaultValue={source} style={{ width: 150 }}>
            <option value="">همه</option>
            {Object.entries(SOURCE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>

          <span className="sep" />
          <span className="flabel">امتیاز از</span>
          <input className="search" style={{ minWidth: 70, maxWidth: 80 }} name="min" defaultValue={minScore} inputMode="numeric" />
          <span className="flabel">تا</span>
          <input className="search" style={{ minWidth: 70, maxWidth: 80 }} name="max" defaultValue={maxScore} inputMode="numeric" />

          <span className="sep" />
          <input className="search" name="q" defaultValue={q} placeholder="جست‌وجوی نام یا متن نظر…" />
          <button className="btn primary" type="submit">
            اعمال
          </button>
          {cycleId || type || source || q || minScore || maxScore ? (
            <Link className="btn ghost" href="/admin/evaluations">
              پاک کردن
            </Link>
          ) : null}
        </form>

        <p className="sub">
          {total ? `${fa(total)} نظر ثبت‌شده` : 'نظری با این فیلترها پیدا نشد'}
          {total > PAGE_SIZE ? ` — صفحهٔ ${fa(page)} از ${fa(pages)}` : ''}
        </p>

        {rows.length === 0 ? (
          <div className="panel">
            <p className="empty">
              هنوز نظری با این شرایط ثبت نشده است. نظرها یا از فرم عمومی سامانه ثبت می‌شوند یا از
              بخش «ورود داده» از گزارش قدیمی جیرا وارد می‌شوند.
            </p>
          </div>
        ) : (
          <div className="tablewrap">
            <table>
              <thead>
                <tr>
                  <th>تاریخ ثبت</th>
                  <th>دوره</th>
                  <th>ارزیاب</th>
                  <th>نوع رابطه</th>
                  <th>فرد مورد ارزیابی</th>
                  <th className="num">امتیاز</th>
                  <th>متن نظر</th>
                  <th>منبع</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const sent = r.comment ? sentiment(r.comment) : null;
                  const anon = r.anonymity === 'ANONYMOUS';
                  return (
                    <tr key={r.id}>
                      <td className="nowrap small">{jDateTime(r.submittedAt)}</td>
                      <td className="nowrap small">{r.cycleTitle}</td>
                      <td className="nm">
                        {r.evaluatorName}
                        {anon ? (
                          <span className="rev">در گزارش‌ها بی‌نام نمایش داده می‌شود</span>
                        ) : null}
                      </td>
                      <td className="nowrap small">{RELATION_LABEL[r.type] ?? r.type}</td>
                      <td className="nm">
                        <Link href={`/admin/reports/${r.targetId}`}>{r.targetName}</Link>
                        {r.targetUnit ? <span className="rev">{r.targetUnit}</span> : null}
                      </td>
                      <td className="num">
                        {r.score === null ? (
                          <span className="tag t-mute">بدون نمره</span>
                        ) : (
                          <>
                            <b>{pct(r.score)}</b>
                            {r.scoreLevel ? (
                              <span className="rev">
                                گزینهٔ {fa(r.scoreLevel)}
                                {r.scoreMax ? ` از ${fa(r.scoreMax)}` : ''}
                              </span>
                            ) : null}
                          </>
                        )}
                      </td>
                      <td>
                        {r.comment ? (
                          <>
                            {sent ? (
                              <span className={'lean ' + (LEAN_CLASS[sent.lean] || 'ln-neu')}>
                                {LEAN_LABEL[sent.lean]}
                              </span>
                            ) : null}
                            <div className="qt">{r.comment}</div>
                          </>
                        ) : (
                          <span className="muted small">—</span>
                        )}
                      </td>
                      <td className="nowrap small">
                        {SOURCE_LABEL[r.source] ?? r.source}
                        {r.externalKey ? <span className="rev">{r.externalKey}</span> : null}
                      </td>
                      <td>
                        <DeleteEvaluationButton id={r.id} name={r.targetName} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {pages > 1 ? (
          <div className="pager">
            {page > 1 ? (
              <Link className="btn sm" href={href({ page: String(page - 1) })}>
                قبلی
              </Link>
            ) : null}
            <span className="muted">
              صفحهٔ {fa(page)} از {fa(pages)}
            </span>
            {page < pages ? (
              <Link className="btn sm" href={href({ page: String(page + 1) })}>
                بعدی
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>
    </>
  );
}
