import Link from 'next/link';
import { desc, isNull, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { cycleParticipants, evaluationAssignments, evaluationCycles, evaluations } from '@/db/schema';
import { CYCLE_STATUS_LABEL, fa, jDate, pct } from '@/lib/format';

export const dynamic = 'force-dynamic';

const STATUS_TAG: Record<string, string> = { DRAFT: 't-mute', ACTIVE: 't-ok', CLOSED: 't-brand' };

/** فهرست دوره‌های ارزیابی، با شاخص‌های خلاصهٔ هر دوره */
export default async function CyclesPage() {
  const cycles = await getDb().select().from(evaluationCycles).orderBy(desc(evaluationCycles.startDate));

  const partCounts = await getDb()
    .select({ cycleId: cycleParticipants.cycleId, count: sql<number>`count(*)::int` })
    .from(cycleParticipants)
    .groupBy(cycleParticipants.cycleId);
  const asgCounts = await getDb()
    .select({
      cycleId: evaluationAssignments.cycleId,
      total: sql<number>`count(*)::int`,
      completed: sql<number>`count(*) filter (where ${evaluationAssignments.status} = 'COMPLETED')::int`,
    })
    .from(evaluationAssignments)
    .groupBy(evaluationAssignments.cycleId);
  const evalCounts = await getDb()
    .select({ cycleId: evaluations.cycleId, count: sql<number>`count(*)::int` })
    .from(evaluations)
    .where(isNull(evaluations.supersededAt))
    .groupBy(evaluations.cycleId);

  const partMap = new Map(partCounts.map((p) => [p.cycleId, p.count]));
  const asgMap = new Map(asgCounts.map((a) => [a.cycleId, a]));
  const evalMap = new Map(evalCounts.map((e) => [e.cycleId, e.count]));

  return (
    <div className="content">
      <div className="pagehead">
        <div>
          <h1>دوره‌های ارزیابی</h1>
          <p className="sub">فهرست همهٔ دوره‌های ارزیابی، به‌همراه وضعیت و پیشرفت ثبت نظرها.</p>
        </div>
        <div className="acts">
          <Link href="/admin/cycles/new" className="btn primary">
            + ایجاد دوره
          </Link>
        </div>
      </div>

      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              <th>عنوان</th>
              <th>بازهٔ شمسی</th>
              <th>وضعیت</th>
              <th className="num">شرکت‌کننده</th>
              <th className="num">تخصیص</th>
              <th className="num">نظر ثبت‌شده</th>
              <th className="num">درصد تکمیل</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {cycles.length ? (
              cycles.map((c) => {
                const asg = asgMap.get(c.id);
                const total = asg?.total ?? 0;
                const completed = asg?.completed ?? 0;
                return (
                  <tr key={c.id}>
                    <td className="nm">
                      <Link href={`/admin/cycles/${c.id}`}>{c.title}</Link>
                      <div className="muted small">{c.code}</div>
                    </td>
                    <td className="nowrap">
                      {jDate(c.startDate)} تا {jDate(c.endDate)}
                    </td>
                    <td>
                      <span className={`tag ${STATUS_TAG[c.status] || 't-mute'}`}>{CYCLE_STATUS_LABEL[c.status]}</span>
                    </td>
                    <td className="num">{fa(partMap.get(c.id) ?? 0)}</td>
                    <td className="num">{fa(total)}</td>
                    <td className="num">{fa(evalMap.get(c.id) ?? 0)}</td>
                    <td className="num">{pct(total ? (completed / total) * 100 : 0)}</td>
                    <td className="num nowrap">
                      <div className="row" style={{ justifyContent: 'flex-end' }}>
                        <Link href={`/admin/cycles/new?cloneFrom=${c.id}`} className="btn sm">
                          کپی از دوره
                        </Link>
                        <Link href={`/admin/cycles/${c.id}?tab=settings`} className="btn sm">
                          تغییر وضعیت
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={8} className="empty">
                  هنوز هیچ دوره‌ای ایجاد نشده است. با دکمهٔ «ایجاد دوره» نخستین دورهٔ ارزیابی را بسازید.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
