import Link from 'next/link';
import { and, asc, eq, ilike, inArray, or, sql, type SQL } from 'drizzle-orm';
import { getDb } from '@/db';
import { employees, orgUnits, relationships } from '@/db/schema';
import { fa } from '@/lib/format';
import { enDigits, normText } from '@/lib/analytics/text';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 25;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type SearchParams = Record<string, string | string[] | undefined>;

function one(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v) ?? '';
}

export default async function EmployeesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const q = one(sp.q).trim();
  const orgUnitId = one(sp.orgUnit).trim();
  const managerId = one(sp.manager).trim();
  const status = one(sp.status).trim(); // '', 'active', 'inactive'
  const rawPage = parseInt(one(sp.page), 10);
  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;

  const conditions: SQL[] = [];
  if (q) {
    const nq = normText(q);
    const cq = enDigits(q).trim();
    const ors: SQL[] = [];
    if (nq) ors.push(ilike(employees.normalizedName, `%${nq}%`));
    if (cq) ors.push(ilike(employees.personnelCode, `%${cq}%`));
    const combined = or(...ors);
    if (combined) conditions.push(combined);
  }
  if (orgUnitId && UUID_RE.test(orgUnitId)) conditions.push(eq(employees.orgUnitId, orgUnitId));
  if (status === 'active') conditions.push(eq(employees.active, true));
  else if (status === 'inactive') conditions.push(eq(employees.active, false));
  if (managerId && UUID_RE.test(managerId)) {
    conditions.push(
      inArray(
        employees.id,
        getDb()
          .select({ id: relationships.targetId })
          .from(relationships)
          .where(
            and(
              eq(relationships.evaluatorId, managerId),
              eq(relationships.type, 'MANAGER'),
              eq(relationships.active, true),
            ),
          ),
      ),
    );
  }
  const where = conditions.length ? and(...conditions) : undefined;

  const [totalRow, totalAllRow, activeAllRow, orgUnitRows, managerIdRows] = await Promise.all([
    getDb().select({ c: sql<number>`count(*)::int` }).from(employees).where(where),
    getDb().select({ c: sql<number>`count(*)::int` }).from(employees),
    getDb().select({ c: sql<number>`count(*)::int` }).from(employees).where(eq(employees.active, true)),
    getDb().select({ id: orgUnits.id, name: orgUnits.name }).from(orgUnits).orderBy(asc(orgUnits.name)),
    getDb()
      .selectDistinct({ id: relationships.evaluatorId })
      .from(relationships)
      .where(and(eq(relationships.type, 'MANAGER'), eq(relationships.active, true))),
  ]);

  const total = totalRow[0].c;
  const totalAll = totalAllRow[0].c;
  const activeAll = activeAllRow[0].c;

  const managerEmployees = managerIdRows.length
    ? await getDb()
        .select({ id: employees.id, fullName: employees.fullName })
        .from(employees)
        .where(
          inArray(
            employees.id,
            managerIdRows.map((m) => m.id),
          ),
        )
        .orderBy(asc(employees.fullName))
    : [];

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  const rows = await getDb()
    .select({
      id: employees.id,
      fullName: employees.fullName,
      personnelCode: employees.personnelCode,
      position: employees.position,
      active: employees.active,
      archivedAt: employees.archivedAt,
      orgUnitName: orgUnits.name,
    })
    .from(employees)
    .leftJoin(orgUnits, eq(orgUnits.id, employees.orgUnitId))
    .where(where)
    .orderBy(asc(employees.fullName))
    .limit(PAGE_SIZE)
    .offset((safePage - 1) * PAGE_SIZE);

  const ids = rows.map((r) => r.id);

  const [managerLinks, stakeholderCounts] = ids.length
    ? await Promise.all([
        getDb()
          .select({
            targetId: relationships.targetId,
            managerId: relationships.evaluatorId,
            managerName: employees.fullName,
          })
          .from(relationships)
          .innerJoin(employees, eq(employees.id, relationships.evaluatorId))
          .where(
            and(
              eq(relationships.type, 'MANAGER'),
              eq(relationships.active, true),
              inArray(relationships.targetId, ids),
            ),
          ),
        getDb()
          .select({ targetId: relationships.targetId, count: sql<number>`count(*)::int` })
          .from(relationships)
          .where(
            and(
              eq(relationships.type, 'STAKEHOLDER'),
              eq(relationships.active, true),
              inArray(relationships.targetId, ids),
            ),
          )
          .groupBy(relationships.targetId),
      ])
    : [[] as { targetId: string; managerId: string; managerName: string }[], [] as { targetId: string; count: number }[]];

  const managerByTarget = new Map(managerLinks.map((m) => [m.targetId, m]));
  const stakeholderCountByTarget = new Map(stakeholderCounts.map((s) => [s.targetId, s.count]));

  function href(next: Record<string, string | number | undefined>) {
    const merged: Record<string, string | number | undefined> = {
      q,
      orgUnit: orgUnitId,
      manager: managerId,
      status,
      page: safePage,
      ...next,
    };
    const params = new URLSearchParams();
    Object.entries(merged).forEach(([k, v]) => {
      if (v === undefined || v === '') return;
      if (k === 'page' && String(v) === '1') return;
      params.set(k, String(v));
    });
    const s = params.toString();
    return `/admin/employees${s ? `?${s}` : ''}`;
  }

  const hasFilters = Boolean(q || orgUnitId || managerId || status);

  return (
    <div className="content">
      <div className="pagehead">
        <div>
          <h1>مدیریت افراد</h1>
          <p className="muted small">فهرست کارکنان، واحد سازمانی و مدیر مستقیم هرکدام</p>
        </div>
        <div className="acts">
          <Link href="/admin/employees/new" className="btn primary">
            + افزودن فرد
          </Link>
        </div>
      </div>

      <div className="kpis" style={{ marginBottom: 14 }}>
        <div className="kpi">
          <div className="k">کل افراد</div>
          <div className="v">{fa(totalAll)}</div>
        </div>
        <div className="kpi">
          <div className="k">فعال</div>
          <div className="v">{fa(activeAll)}</div>
        </div>
        <div className="kpi">
          <div className="k">غیرفعال</div>
          <div className="v">{fa(totalAll - activeAll)}</div>
        </div>
      </div>

      <form method="GET" className="filters">
        <input
          type="search"
          name="q"
          defaultValue={q}
          className="search"
          placeholder="جست‌وجوی نام یا کد پرسنلی…"
          aria-label="جست‌وجو"
        />
        <select name="orgUnit" defaultValue={orgUnitId} className="select" style={{ maxWidth: 200 }} aria-label="واحد سازمانی">
          <option value="">همهٔ واحدها</option>
          {orgUnitRows.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
        <select name="manager" defaultValue={managerId} className="select" style={{ maxWidth: 200 }} aria-label="مدیر مستقیم">
          <option value="">همهٔ مدیران</option>
          {managerEmployees.map((m) => (
            <option key={m.id} value={m.id}>
              {m.fullName}
            </option>
          ))}
        </select>
        <select name="status" defaultValue={status} className="select" style={{ maxWidth: 160 }} aria-label="وضعیت">
          <option value="">همهٔ وضعیت‌ها</option>
          <option value="active">فعال</option>
          <option value="inactive">غیرفعال</option>
        </select>
        <button type="submit" className="btn primary sm">
          اعمال فیلتر
        </button>
        {hasFilters ? (
          <Link href="/admin/employees" className="btn ghost sm">
            پاک‌کردن فیلتر
          </Link>
        ) : null}
      </form>

      <p className="sub">{fa(total)} نفر یافت شد.</p>

      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              <th>نام</th>
              <th>کد پرسنلی</th>
              <th>واحد</th>
              <th>سمت</th>
              <th>مدیر مستقیم</th>
              <th className="num">ذی‌نفعان</th>
              <th>وضعیت</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="empty">
                  با این فیلترها فردی یافت نشد. فیلترها را تغییر دهید یا فرد تازه‌ای اضافه کنید.
                </td>
              </tr>
            ) : (
              rows.map((e) => {
                const manager = managerByTarget.get(e.id);
                const stCount = stakeholderCountByTarget.get(e.id) ?? 0;
                return (
                  <tr key={e.id}>
                    <td className="nm">
                      <Link href={`/admin/employees/${e.id}`}>{e.fullName}</Link>
                    </td>
                    <td className="num">{e.personnelCode ? fa(e.personnelCode) : '—'}</td>
                    <td>{e.orgUnitName ?? '—'}</td>
                    <td>{e.position ?? '—'}</td>
                    <td>
                      {manager ? <Link href={`/admin/employees/${manager.managerId}`}>{manager.managerName}</Link> : '—'}
                    </td>
                    <td className="num">{fa(stCount)}</td>
                    <td>
                      {e.archivedAt ? (
                        <span className="tag t-mute">آرشیوشده</span>
                      ) : e.active ? (
                        <span className="tag t-ok">فعال</span>
                      ) : (
                        <span className="tag t-lo">غیرفعال</span>
                      )}
                    </td>
                    <td>
                      <Link href={`/admin/employees/${e.id}`} className="btn ghost sm">
                        ویرایش
                      </Link>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 ? (
        <div className="pager">
          {safePage > 1 ? (
            <Link href={href({ page: safePage - 1 })} className="btn sm">
              قبلی
            </Link>
          ) : null}
          <span className="muted small">
            صفحهٔ {fa(safePage)} از {fa(totalPages)}
          </span>
          {safePage < totalPages ? (
            <Link href={href({ page: safePage + 1 })} className="btn sm">
              بعدی
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
