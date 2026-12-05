import Link from 'next/link';
import { and, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb } from '@/db';
import {
  employees,
  evaluationAssignments,
  evaluationCycles,
  orgUnits,
  type AssignmentStatusValue,
  type RelationTypeValue,
} from '@/db/schema';
import { ASSIGNMENT_STATUS_LABEL, RELATION_LABEL, fa, jDate, pct } from '@/lib/format';
import { env } from '@/lib/env';
import { linkBaseUrl } from '@/lib/appSettings';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 30;
const RELATION_VALUES: RelationTypeValue[] = ['MANAGER', 'STAKEHOLDER', 'PEER', 'SELF', 'OTHER'];
const STATUS_VALUES: AssignmentStatusValue[] = ['PENDING', 'COMPLETED', 'EXEMPT'];

interface Filters {
  cycleId: string;
  evaluatorId: string;
  targetId: string;
  orgUnitId: string;
  type: string;
  status: string;
  q: string;
  page: number;
}

function buildHref(f: Filters, overrides: Partial<Record<keyof Filters, string | number>>) {
  const merged: Record<string, string | number> = { ...f, ...overrides };
  const params = new URLSearchParams();
  Object.entries(merged).forEach(([k, v]) => {
    if (k === 'page' && String(v) === '1') return;
    if (v === undefined || v === null || v === '' || v === 'all') return;
    params.set(k, String(v));
  });
  const qs = params.toString();
  return `/admin/assignments${qs ? `?${qs}` : ''}`;
}

/** ابزار پیگیری تخصیص‌ها در همهٔ دوره‌ها — فیلتر، جست‌وجو، صفحه‌بندی و کپی لینک هر تخصیص */
export default async function AssignmentsTrackerPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const sp = await searchParams;
  const linkBase = await linkBaseUrl();
  const filters: Filters = {
    cycleId: sp.cycleId || 'all',
    evaluatorId: sp.evaluatorId || 'all',
    targetId: sp.targetId || 'all',
    orgUnitId: sp.orgUnitId || 'all',
    type: sp.type || 'all',
    status: sp.status || 'all',
    q: sp.q || '',
    page: Math.max(1, Number(sp.page) || 1),
  };

  const evaluatorTable = alias(employees, 'evaluator_emp');
  const targetTable = alias(employees, 'target_emp');

  const conditions = [
    filters.cycleId !== 'all' ? eq(evaluationAssignments.cycleId, filters.cycleId) : undefined,
    filters.evaluatorId !== 'all' ? eq(evaluationAssignments.evaluatorId, filters.evaluatorId) : undefined,
    filters.targetId !== 'all' ? eq(evaluationAssignments.targetId, filters.targetId) : undefined,
    filters.orgUnitId !== 'all' ? eq(targetTable.orgUnitId, filters.orgUnitId) : undefined,
    filters.type !== 'all' ? eq(evaluationAssignments.type, filters.type as RelationTypeValue) : undefined,
    filters.status !== 'all' ? eq(evaluationAssignments.status, filters.status as AssignmentStatusValue) : undefined,
    filters.q.trim()
      ? or(ilike(evaluatorTable.fullName, `%${filters.q.trim()}%`), ilike(targetTable.fullName, `%${filters.q.trim()}%`))
      : undefined,
  ];
  const whereClause = and(...conditions);

  const [{ total, completed }] = await getDb()
    .select({
      total: sql<number>`count(*)::int`,
      completed: sql<number>`count(*) filter (where ${evaluationAssignments.status} = 'COMPLETED')::int`,
    })
    .from(evaluationAssignments)
    .innerJoin(evaluatorTable, eq(evaluatorTable.id, evaluationAssignments.evaluatorId))
    .innerJoin(targetTable, eq(targetTable.id, evaluationAssignments.targetId))
    .leftJoin(orgUnits, eq(orgUnits.id, targetTable.orgUnitId))
    .where(whereClause);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const safePage = Math.min(filters.page, totalPages);

  const rows = await getDb()
    .select({
      id: evaluationAssignments.id,
      cycleTitle: evaluationCycles.title,
      evaluatorName: evaluatorTable.fullName,
      targetName: targetTable.fullName,
      orgUnitName: orgUnits.name,
      type: evaluationAssignments.type,
      status: evaluationAssignments.status,
      token: evaluationAssignments.token,
      createdAt: evaluationAssignments.createdAt,
    })
    .from(evaluationAssignments)
    .innerJoin(evaluatorTable, eq(evaluatorTable.id, evaluationAssignments.evaluatorId))
    .innerJoin(targetTable, eq(targetTable.id, evaluationAssignments.targetId))
    .innerJoin(evaluationCycles, eq(evaluationCycles.id, evaluationAssignments.cycleId))
    .leftJoin(orgUnits, eq(orgUnits.id, targetTable.orgUnitId))
    .where(whereClause)
    .orderBy(desc(evaluationAssignments.createdAt))
    .limit(PAGE_SIZE)
    .offset((safePage - 1) * PAGE_SIZE);

  const [cycles, people, units] = await Promise.all([
    getDb()
      .select({ id: evaluationCycles.id, title: evaluationCycles.title })
      .from(evaluationCycles)
      .orderBy(desc(evaluationCycles.startDate)),
    getDb().select({ id: employees.id, fullName: employees.fullName }).from(employees).orderBy(employees.fullName),
    getDb().select({ id: orgUnits.id, name: orgUnits.name }).from(orgUnits).orderBy(orgUnits.name),
  ]);

  return (
    <div className="content">
      <div className="pagehead">
        <div>
          <h1>تخصیص ارزیاب‌ها</h1>
          <p className="sub">پیگیری همهٔ تخصیص‌های ارزیابی در تمام دوره‌ها، با فیلتر و جست‌وجو.</p>
        </div>
      </div>

      <div className="kpis">
        <div className="kpi">
          <div className="k">کل ارزیابی‌ها</div>
          <div className="v">{fa(total)}</div>
        </div>
        <div className="kpi">
          <div className="k">تکمیل شده</div>
          <div className="v">{fa(completed)}</div>
        </div>
        <div className="kpi">
          <div className="k">تکمیل نشده</div>
          <div className="v">{fa(total - completed)}</div>
        </div>
        <div className="kpi">
          <div className="k">درصد تکمیل</div>
          <div className="v">{pct(total ? (completed / total) * 100 : 0)}</div>
        </div>
      </div>

      <form method="get" className="filters mt14">
        <span className="flabel">دوره</span>
        <select name="cycleId" className="select" defaultValue={filters.cycleId}>
          <option value="all">همهٔ دوره‌ها</option>
          {cycles.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>

        <span className="flabel">ارزیاب</span>
        <select name="evaluatorId" className="select" defaultValue={filters.evaluatorId}>
          <option value="all">همهٔ ارزیاب‌ها</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.fullName}
            </option>
          ))}
        </select>

        <span className="flabel">فرد</span>
        <select name="targetId" className="select" defaultValue={filters.targetId}>
          <option value="all">همهٔ افراد</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.fullName}
            </option>
          ))}
        </select>

        <span className="flabel">واحد سازمانی</span>
        <select name="orgUnitId" className="select" defaultValue={filters.orgUnitId}>
          <option value="all">همهٔ واحدها</option>
          {units.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>

        <span className="sep" />

        <span className="flabel">نوع رابطه</span>
        <select name="type" className="select" defaultValue={filters.type}>
          <option value="all">همه</option>
          {RELATION_VALUES.map((t) => (
            <option key={t} value={t}>
              {RELATION_LABEL[t]}
            </option>
          ))}
        </select>

        <span className="flabel">وضعیت</span>
        <select name="status" className="select" defaultValue={filters.status}>
          <option value="all">همه</option>
          {STATUS_VALUES.map((s) => (
            <option key={s} value={s}>
              {ASSIGNMENT_STATUS_LABEL[s]}
            </option>
          ))}
        </select>

        <input type="search" name="q" className="search" defaultValue={filters.q} placeholder="جست‌وجوی نام ارزیاب یا فرد…" />

        <button className="btn primary sm" type="submit">
          اعمال فیلتر
        </button>
        <Link href="/admin/assignments" className="btn ghost sm">
          پاک‌کردن فیلترها
        </Link>
      </form>

      <div className="tablewrap mt14">
        <table>
          <thead>
            <tr>
              <th>ارزیاب</th>
              <th>مورد ارزیابی</th>
              <th>نوع رابطه</th>
              <th>وضعیت</th>
              <th>تاریخ ثبت</th>
              <th>لینک اختصاصی</th>
            </tr>
          </thead>
          <tbody>
            {rows.length ? (
              rows.map((r) => {
                const link = `${linkBase}/evaluate/${r.token}`;
                return (
                  <tr key={r.id}>
                    <td className="nm">{r.evaluatorName}</td>
                    <td>
                      {r.targetName}
                      {r.orgUnitName ? <div className="muted small">{r.orgUnitName}</div> : null}
                    </td>
                    <td>{RELATION_LABEL[r.type]}</td>
                    <td>
                      <span className={`tag ${r.status === 'COMPLETED' ? 't-ok' : r.status === 'EXEMPT' ? 't-mute' : 't-diff'}`}>
                        {ASSIGNMENT_STATUS_LABEL[r.status]}
                      </span>
                    </td>
                    <td className="nowrap">{jDate(r.createdAt)}</td>
                    <td>
                      <div className="copybox">
                        <code>{link}</code>
                        <a className="btn sm" href={link} target="_blank" rel="noreferrer">
                          باز کردن
                        </a>
                      </div>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={6} className="empty">
                  با این فیلترها هیچ تخصیصی پیدا نشد. فیلترها را تغییر دهید یا از تب «تخصیص‌ها» در هر دوره،
                  تخصیص‌ها را تولید کنید.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="pager">
        <Link
          href={buildHref(filters, { page: Math.max(1, safePage - 1) })}
          className="btn sm"
          aria-disabled={safePage <= 1}
        >
          قبلی
        </Link>
        <span>
          صفحهٔ {fa(safePage)} از {fa(totalPages)} — {fa(total)} مورد
        </span>
        <Link
          href={buildHref(filters, { page: Math.min(totalPages, safePage + 1) })}
          className="btn sm"
          aria-disabled={safePage >= totalPages}
        >
          بعدی
        </Link>
      </div>
    </div>
  );
}
