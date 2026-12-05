import Link from 'next/link';
import { eq, isNull, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { employees, evaluationAssignments, evaluationCycles, evaluations, relationships } from '@/db/schema';
import { TAGS } from '@/lib/analytics';
import { analyzeCycle, defaultCycleId } from '@/lib/analytics/load';
import { CYCLE_STATUS_LABEL, TAG_CLASS, fa, pct } from '@/lib/format';

export const dynamic = 'force-dynamic';

/** فقط تگ‌های نیازمند توجه — مطابق نوار فیلتر داشبورد تحلیلی */
const PRIORITY_TAGS: string[] = [TAGS.HIGH, TAGS.LOW, TAGS.DIFF, TAGS.CONFLICT];

const CYCLE_STATUS_TAG: Record<string, string> = { DRAFT: 't-mute', ACTIVE: 't-ok', CLOSED: 't-diff' };

/** درصدهای کسری صفر تا یک (نرخ مشارکت) با علامت درصد فارسی */
const pctFrac = (x: number) => pct(x * 100);

/**
 * داشبورد اصلی پنل مدیریت — یک نمای کلی آرام از وضعیت سازمان و دورهٔ جاری،
 * به‌علاوهٔ دو فهرست کوتاه برای پیگیری سریع (ارزیاب‌های عقب‌مانده و افراد
 * نیازمند توجه) و دسترسی سریع به بخش‌های اصلی. جزئیات کامل در «داشبورد تحلیلی» است.
 */
export default async function AdminDashboardPage() {
  const [employeeRow, relRow, evalRow, asgRow, cycleRow, cycleId] = await Promise.all([
    getDb()
      .select({ activeEmployees: sql<number>`count(*)::int` })
      .from(employees)
      .where(eq(employees.active, true)),
    getDb()
      .select({
        managers: sql<number>`count(distinct ${relationships.evaluatorId}) filter (where ${relationships.type} = 'MANAGER')::int`,
        stakeholders: sql<number>`count(distinct ${relationships.evaluatorId}) filter (where ${relationships.type} = 'STAKEHOLDER')::int`,
      })
      .from(relationships)
      .where(eq(relationships.active, true)),
    getDb()
      .select({ submitted: sql<number>`count(*)::int` })
      .from(evaluations)
      .where(isNull(evaluations.supersededAt)),
    getDb()
      .select({
        completed: sql<number>`count(*) filter (where ${evaluationAssignments.status} = 'COMPLETED')::int`,
        pending: sql<number>`count(*) filter (where ${evaluationAssignments.status} = 'PENDING')::int`,
      })
      .from(evaluationAssignments),
    getDb()
      .select({ activeCycles: sql<number>`count(*)::int` })
      .from(evaluationCycles)
      .where(eq(evaluationCycles.status, 'ACTIVE')),
    defaultCycleId(),
  ]);

  const activeEmployees = employeeRow[0].activeEmployees;
  const managers = relRow[0].managers;
  const stakeholders = relRow[0].stakeholders;
  const submitted = evalRow[0].submitted;
  const completed = asgRow[0].completed;
  const pending = asgRow[0].pending;
  const activeCycles = cycleRow[0].activeCycles;
  const participation = completed + pending > 0 ? (completed / (completed + pending)) * 100 : 0;

  const analytics = cycleId ? await analyzeCycle(cycleId) : null;
  const reviewerShortlist = analytics
    ? analytics.result.reviewers.filter((r) => r.missing > 0).slice(0, 5)
    : [];
  const flaggedShortlist = analytics
    ? analytics.result.people.filter((p) => p.tags.some((t) => PRIORITY_TAGS.includes(t))).slice(0, 5)
    : [];

  return (
    <div className="content">
      <div className="pagehead">
        <div>
          <h1>داشبورد مدیریت</h1>
          <p className="sub">نمای کلی وضعیت سازمان و دورهٔ ارزیابی جاری.</p>
        </div>
        <div className="acts">
          <Link href="/admin/analytics" className="btn primary sm">
            داشبورد تحلیلی کامل
          </Link>
        </div>
      </div>

      <div className="kpis">
        <div className="kpi">
          <div className="k">تعداد کارکنان</div>
          <div className="v">{fa(activeEmployees)}</div>
          <div className="s">فعال در سازمان</div>
        </div>
        <div className="kpi">
          <div className="k">تعداد مدیران</div>
          <div className="v">{fa(managers)}</div>
          <div className="s">با رابطهٔ ارزیابی فعال</div>
        </div>
        <div className="kpi">
          <div className="k">تعداد ذی‌نفعان</div>
          <div className="v">{fa(stakeholders)}</div>
          <div className="s">با رابطهٔ ارزیابی فعال</div>
        </div>
        <div className="kpi">
          <div className="k">ارزیابی‌های ثبت‌شده</div>
          <div className="v">{fa(submitted)}</div>
          <div className="s">در همهٔ دوره‌ها</div>
        </div>
        <div className="kpi">
          <div className="k">تکمیل‌شده</div>
          <div className="v">{fa(completed)}</div>
          <div className="s">از {fa(completed + pending)} تخصیص</div>
        </div>
        <div className="kpi">
          <div className="k">ناقص</div>
          <div className="v">{fa(pending)}</div>
          <div className="s">هنوز نظر ثبت نشده</div>
        </div>
        <div className="kpi">
          <div className="k">دوره‌های فعال</div>
          <div className="v">{fa(activeCycles)}</div>
          <div className="s">در حال اجرا</div>
        </div>
        <div className="kpi">
          <div className="k">درصد مشارکت</div>
          <div className="v">{pct(participation)}</div>
          <div className="bar-track">
            <div className="bar-fill" style={{ width: `${participation.toFixed(1)}%` }} />
          </div>
        </div>
      </div>

      {!analytics ? (
        <div className="panel empty mt14">
          هنوز هیچ دوره‌ای ایجاد نشده است. برای شروع ارزیابی، از صفحهٔ «دوره‌های ارزیابی» یک دوره بسازید.
          <div className="row mt14" style={{ justifyContent: 'center' }}>
            <Link href="/admin/cycles" className="btn primary sm">
              رفتن به دوره‌های ارزیابی
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div className="panel mt14">
            <h3>
              وضعیت دوره جاری —{' '}
              <span className={`tag ${CYCLE_STATUS_TAG[analytics.cycle.status] || 't-mute'}`}>
                {CYCLE_STATUS_LABEL[analytics.cycle.status]}
              </span>
            </h3>
            <p className="hint">
              دوره‌ای که هم‌اکنون فعال است، وگرنه تازه‌ترین دوره — همان دوره‌ای که «داشبورد تحلیلی» به‌صورت
              پیش‌فرض نشان می‌دهد.
            </p>
            <p style={{ margin: '0 0 4px', fontSize: 13 }}>
              {analytics.cycle.title} — {fa(analytics.result.reviewers.length)} ارزیاب —{' '}
              {fa(analytics.result.stats.totalDone)} از {fa(analytics.result.stats.totalAssigned)} نظر ثبت‌شده —{' '}
              {pctFrac(analytics.result.stats.pct)} تکمیل
            </p>
            <div className="bar-track">
              <div className="bar-fill" style={{ width: `${(analytics.result.stats.pct * 100).toFixed(1)}%` }} />
            </div>
            <div className="row mt14">
              <Link href={`/admin/analytics?cycle=${analytics.cycle.id}`} className="btn sm">
                مشاهده داشبورد تحلیلی این دوره
              </Link>
              <Link href={`/admin/cycles/${analytics.cycle.id}`} className="btn ghost sm">
                تنظیمات این دوره
              </Link>
            </div>
          </div>

          <div className="grid2 mt14">
            <div className="panel">
              <h3>ارزیاب‌های عقب‌مانده</h3>
              <p className="hint">ارزیاب‌هایی از دورهٔ «{analytics.cycle.title}» که هنوز نظرشان را کامل ثبت نکرده‌اند.</p>
              {reviewerShortlist.length ? (
                <ul className="an-xlist">
                  {reviewerShortlist.map((r) => (
                    <li key={r.id}>
                      <span>{r.name}</span>
                      <b>
                        {fa(r.missing)} از {fa(r.assigned)} باقی‌مانده
                      </b>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted small">همهٔ ارزیاب‌ها نظرهای خود را کامل ثبت کرده‌اند.</p>
              )}
              <Link href={`/admin/analytics?cycle=${analytics.cycle.id}&tab=reviewers`} className="btn ghost sm mt8">
                مشاهده فهرست کامل ارزیاب‌ها
              </Link>
            </div>

            <div className="panel">
              <h3>افراد نیازمند توجه</h3>
              <p className="hint">
                افرادی از دورهٔ «{analytics.cycle.title}» با نمرهٔ مشکوک، اختلاف‌نظر ارزیاب‌ها یا تناقض متن و نمره.
              </p>
              {flaggedShortlist.length ? (
                <ul className="an-xlist">
                  {flaggedShortlist.map((p) => (
                    <li key={p.id}>
                      <span>
                        {p.name} <span className={`tag ${TAG_CLASS[p.tag] || 't-mute'}`}>{p.tag}</span>
                      </span>
                      <b>{pct(p.final)}</b>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted small">در این دوره فردی با الگوی نمرهٔ مشکوک دیده نشده است.</p>
              )}
              <Link href={`/admin/analytics?cycle=${analytics.cycle.id}&tab=analysis`} className="btn ghost sm mt8">
                مشاهده فهرست کامل تحلیل و تگ‌ها
              </Link>
            </div>
          </div>
        </>
      )}

      <div className="panel mt14">
        <h3>دسترسی سریع</h3>
        <div className="row mt8">
          <Link href="/admin/employees" className="btn sm">
            افراد
          </Link>
          <Link href="/admin/relationships" className="btn sm">
            روابط ارزیابی
          </Link>
          <Link href="/admin/cycles" className="btn sm">
            دوره‌های ارزیابی
          </Link>
          <Link href="/admin/assignments" className="btn sm">
            تخصیص ارزیاب‌ها
          </Link>
          <Link href="/admin/analytics" className="btn sm">
            داشبورد تحلیلی
          </Link>
        </div>
      </div>
    </div>
  );
}
