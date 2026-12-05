import Link from 'next/link';
import { desc, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { adminUsers, importBatches } from '@/db/schema';
import { jDateTime } from '@/lib/format';

export const dynamic = 'force-dynamic';

const KIND_LABEL: Record<string, string> = {
  EXCEL: 'اکسل افراد و روابط',
  JIRA: 'گزارش Jira',
};

const STATUS_TAG: Record<string, string> = {
  SUCCESS: 't-ok',
  PARTIAL: 't-diff',
  FAILED: 't-lo',
  PENDING: 't-mute',
};

const STATUS_LABEL: Record<string, string> = {
  SUCCESS: 'موفق',
  PARTIAL: 'ناقص',
  FAILED: 'ناموفق',
  PENDING: 'در جریان',
};

/** یک خط خلاصه از summary jsonb می‌سازد؛ ساختار آن بسته به kind فرق دارد */
function summaryLine(kind: string, summary: unknown): string {
  const s = (summary && typeof summary === 'object' ? (summary as Record<string, unknown>) : {}) as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === 'number' ? v.toLocaleString('fa-IR') : '۰');
  const conflictsLen = Array.isArray(s.conflicts) ? s.conflicts.length : 0;
  if (kind === 'EXCEL') {
    return `${num(s.createdEmployees)} کارمند تازه، ${num(s.changedEmployees)} به‌روزرسانی، ${num(s.createdRelationships)} رابطهٔ تازه، ${conflictsLen.toLocaleString('fa-IR')} تعارض`;
  }
  if (kind === 'JIRA') {
    return `${num(s.committed)} ثبت‌شده، ${num(s.duplicates)} تکراری، ${num(s.failed)} ناموفق، ${conflictsLen.toLocaleString('fa-IR')} تعارض`;
  }
  return '—';
}

export default async function ImportsPage() {
  const batches = await getDb()
    .select({
      id: importBatches.id,
      kind: importBatches.kind,
      fileName: importBatches.fileName,
      status: importBatches.status,
      summary: importBatches.summary,
      createdAt: importBatches.createdAt,
      createdByName: adminUsers.name,
    })
    .from(importBatches)
    .leftJoin(adminUsers, eq(adminUsers.id, importBatches.createdById))
    .orderBy(desc(importBatches.createdAt))
    .limit(50);

  return (
    <div className="content">
      <div className="pagehead">
        <div>
          <h1>ورود داده</h1>
          <p className="muted small">ورود افراد، روابط و نظرهای قدیمی از فایل‌های اکسل و Jira</p>
        </div>
      </div>

      <div className="grid2" style={{ marginBottom: 20 }}>
        <div className="panel">
          <h3>ورود افراد و روابط از اکسل</h3>
          <p className="muted small">
            فایل اکسل یا CSV شامل نام افراد، مدیر مستقیم و ذی‌نفعان را بارگذاری کنید. کارمندان تازه ساخته
            می‌شوند، کارمندان موجود به‌روزرسانی می‌شوند و روابط ارزیابی ساخته می‌شود. هیچ داده‌ای حذف نمی‌شود.
          </p>
          <Link href="/admin/imports/excel" className="btn primary">
            شروع ورود اکسل
          </Link>
        </div>
        <div className="panel">
          <h3>ورود نظرهای قدیمی از Jira</h3>
          <p className="muted small">
            خروجی HTML گزارش Jira را برای یک دورهٔ مشخص بارگذاری کنید تا نظرهای ثبت‌شدهٔ قدیمی به‌عنوان
            ارزیابی وارد شوند. پیش‌نیاز: افراد و روابط باید پیش‌تر از اکسل وارد شده باشند.
          </p>
          <Link href="/admin/imports/jira" className="btn primary">
            شروع ورود Jira
          </Link>
        </div>
      </div>

      <h3>تاریخچهٔ ورود داده</h3>
      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              <th>تاریخ</th>
              <th>نوع</th>
              <th>فایل</th>
              <th>وضعیت</th>
              <th>خلاصه</th>
              <th>کاربر</th>
            </tr>
          </thead>
          <tbody>
            {batches.length === 0 ? (
              <tr>
                <td colSpan={6} className="empty">
                  هنوز هیچ ورود دادهٔ ثبت نشده است.
                </td>
              </tr>
            ) : (
              batches.map((b) => (
                <tr key={b.id}>
                  <td className="nowrap">{jDateTime(b.createdAt)}</td>
                  <td>{KIND_LABEL[b.kind] || b.kind}</td>
                  <td className="nm">{b.fileName}</td>
                  <td>
                    <span className={`tag ${STATUS_TAG[b.status] || 't-mute'}`}>
                      {STATUS_LABEL[b.status] || b.status}
                    </span>
                  </td>
                  <td className="qt">{summaryLine(b.kind, b.summary)}</td>
                  <td>{b.createdByName || '—'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
