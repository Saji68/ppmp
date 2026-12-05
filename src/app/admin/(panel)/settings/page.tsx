import packageInfo from '../../../../../package.json';
import { asc, isNull, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import {
  adminUsers,
  employees,
  evaluationCycles,
  evaluations,
  importBatches,
  orgUnits,
  relationships,
  settings,
} from '@/db/schema';
import { requireWriter } from '@/lib/auth';
import { env } from '@/lib/env';
import AdminUsersPanel, { type AdminUserRow } from '@/components/admin/settings/AdminUsersPanel';
import GeneralSettingsForm, { type GeneralSettingsValues } from '@/components/admin/settings/GeneralSettingsForm';
import { fa } from '@/lib/format';

export const dynamic = 'force-dynamic';

const SETTING_DEFAULTS: GeneralSettingsValues = {
  orgName: '',
  baseUrl: '',
  finishMessage: 'با تشکر از وقتی که گذاشتید؛ نظر شما با موفقیت ثبت شد.',
};

/** نام میزبان و دیتابیس هدف را بدون افشای نام‌کاربری/رمز عبور نشان می‌دهد */
function safeDbTarget(): string {
  try {
    const u = new URL(env.databaseUrl);
    const port = u.port || '5432';
    return `${u.hostname}:${port}${u.pathname}`;
  } catch {
    return 'نامشخص';
  }
}

function appVersion(): string {
  return packageInfo.version;
}

export default async function SettingsPage() {
  const user = await requireWriter();

  const [userRows, settingRows, countRows] = await Promise.all([
    getDb()
      .select({
        id: adminUsers.id,
        username: adminUsers.username,
        name: adminUsers.name,
        email: adminUsers.email,
        role: adminUsers.role,
        active: adminUsers.active,
        mustChangePass: adminUsers.mustChangePass,
        lastLoginAt: adminUsers.lastLoginAt,
        createdAt: adminUsers.createdAt,
      })
      .from(adminUsers)
      .orderBy(asc(adminUsers.username)),
    getDb().select().from(settings),
    Promise.all([
      getDb().select({ c: sql<number>`count(*)::int` }).from(employees),
      getDb().select({ c: sql<number>`count(*)::int` }).from(orgUnits),
      getDb().select({ c: sql<number>`count(*)::int` }).from(relationships),
      getDb().select({ c: sql<number>`count(*)::int` }).from(evaluationCycles),
      getDb().select({ c: sql<number>`count(*)::int` }).from(evaluations).where(isNull(evaluations.supersededAt)),
      getDb().select({ c: sql<number>`count(*)::int` }).from(importBatches),
    ]),
  ]);

  const [employeeCount, orgUnitCount, relationshipCount, cycleCount, evaluationCount, importCount] = countRows.map(
    (r) => r[0].c,
  );

  const byKey = new Map(settingRows.map((r) => [r.key, r.value]));
  const generalValues: GeneralSettingsValues = { ...SETTING_DEFAULTS };
  (Object.keys(SETTING_DEFAULTS) as (keyof GeneralSettingsValues)[]).forEach((k) => {
    const v = byKey.get(k);
    if (typeof v === 'string') generalValues[k] = v;
  });

  const users: AdminUserRow[] = userRows.map((u) => ({
    ...u,
    lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
    createdAt: u.createdAt.toISOString(),
  }));

  return (
    <div className="content">
      <div className="pagehead">
        <div>
          <h1>تنظیمات</h1>
          <p className="muted small">کاربران مدیریتی، تنظیمات عمومی سامانه و وضعیت سامانه</p>
        </div>
      </div>

      <h3>کاربران مدیریتی</h3>
      <div className="panel" style={{ marginBottom: 20 }}>
        <AdminUsersPanel initialUsers={users} currentUserId={user.id} />
      </div>

      <h3>تنظیمات عمومی</h3>
      <div className="panel" style={{ marginBottom: 20, maxWidth: 560 }}>
        <GeneralSettingsForm initial={generalValues} />
      </div>

      <h3>وضعیت سامانه</h3>
      <div className="panel">
        <div className="kpis" style={{ marginBottom: 14 }}>
          <div className="kpi">
            <div className="k">افراد</div>
            <div className="v">{fa(employeeCount)}</div>
          </div>
          <div className="kpi">
            <div className="k">واحدهای سازمانی</div>
            <div className="v">{fa(orgUnitCount)}</div>
          </div>
          <div className="kpi">
            <div className="k">روابط ارزیابی</div>
            <div className="v">{fa(relationshipCount)}</div>
          </div>
          <div className="kpi">
            <div className="k">دوره‌های ارزیابی</div>
            <div className="v">{fa(cycleCount)}</div>
          </div>
          <div className="kpi">
            <div className="k">ارزیابی‌های ثبت‌شده</div>
            <div className="v">{fa(evaluationCount)}</div>
          </div>
          <div className="kpi">
            <div className="k">دفعات ورود داده</div>
            <div className="v">{fa(importCount)}</div>
          </div>
        </div>
        <div className="grid2">
          <div>
            <span className="muted small">نسخهٔ برنامه</span>
            <div className="nm" dir="ltr">
              {appVersion()}
            </div>
          </div>
          <div>
            <span className="muted small">مقصد پایگاه داده</span>
            <div className="nm" dir="ltr">
              {safeDbTarget()}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
