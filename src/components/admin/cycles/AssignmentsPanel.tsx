'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { fa, pct, RELATION_LABEL } from '@/lib/format';

export interface AssignmentTypeSummary {
  type: string;
  total: number;
  completed: number;
}

async function call(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({ ok: false, error: 'پاسخ نامعتبر از سرور.' }));
  if (!res.ok || !data.ok) throw new Error(data.error || 'عملیات ناموفق بود.');
  return data.data;
}

/** تب «تخصیص‌ها»ی یک دوره: تولید خودکار تخصیص‌ها + جدول خلاصهٔ وضعیت به تفکیک نوع رابطه */
export default function AssignmentsPanel({
  cycleId,
  summary,
}: {
  cycleId: string;
  summary: AssignmentTypeSummary[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function generate() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const data = await call(`/api/admin/cycles/${cycleId}/assignments`, 'POST', { action: 'generate' });
      setNotice(
        `${fa(data.created)} تخصیص تازه ساخته شد (${fa(data.skipped)} مورد از قبل موجود بود؛ مجموع ${fa(data.total)}).`,
      );
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تولید تخصیص‌ها ناموفق بود.');
    } finally {
      setBusy(false);
    }
  }

  const total = summary.reduce((s, r) => s + r.total, 0);
  const completed = summary.reduce((s, r) => s + r.completed, 0);

  return (
    <div className="panel">
      <h3>تخصیص ارزیاب‌ها</h3>
      <p className="hint">
        با «تولید خودکار تخصیص‌ها»، از روی روابط ثبت‌شده و شرکت‌کنندگان این دوره، برای هر رابطهٔ فعال یک تخصیص
        ساخته می‌شود. تخصیص‌های موجود دست‌نخورده می‌مانند و دوباره ساخته نمی‌شوند.
      </p>
      <button className="btn primary" type="button" onClick={generate} disabled={busy}>
        {busy ? 'در حال تولید…' : 'تولید خودکار تخصیص‌ها'}
      </button>

      {notice ? <div className="notice info mt14">{notice}</div> : null}
      {error ? (
        <div className="notice err mt14" role="alert">
          {error}
        </div>
      ) : null}

      <div className="kpis mt20">
        <div className="kpi">
          <div className="k">کل تخصیص‌ها</div>
          <div className="v">{fa(total)}</div>
        </div>
        <div className="kpi">
          <div className="k">تکمیل‌شده</div>
          <div className="v">{fa(completed)}</div>
        </div>
        <div className="kpi">
          <div className="k">تکمیل‌نشده</div>
          <div className="v">{fa(total - completed)}</div>
        </div>
        <div className="kpi">
          <div className="k">درصد تکمیل</div>
          <div className="v">{pct(total ? (completed / total) * 100 : 0)}</div>
        </div>
      </div>

      <div className="tablewrap mt14">
        <table>
          <thead>
            <tr>
              <th>نوع رابطه</th>
              <th className="num">کل</th>
              <th className="num">تکمیل‌شده</th>
              <th className="num">تکمیل‌نشده</th>
              <th className="num">درصد تکمیل</th>
            </tr>
          </thead>
          <tbody>
            {summary.length ? (
              summary.map((r) => (
                <tr key={r.type}>
                  <td className="nm">{RELATION_LABEL[r.type] || r.type}</td>
                  <td className="num">{fa(r.total)}</td>
                  <td className="num">{fa(r.completed)}</td>
                  <td className="num">{fa(r.total - r.completed)}</td>
                  <td className="num">{pct(r.total ? (r.completed / r.total) * 100 : 0)}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={5} className="empty">
                  هنوز هیچ تخصیصی برای این دوره ساخته نشده است. دکمهٔ «تولید خودکار تخصیص‌ها» را بزنید، یا ابتدا از
                  تب «شرکت‌کنندگان» افراد لازم را اضافه کنید.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <p className="hint mt14">
        برای مدیریت دقیق‌تر هر تخصیص (فیلتر، جست‌وجو و کپی لینک اختصاصی هر ردیف) از صفحهٔ{' '}
        <a href="/admin/assignments">تخصیص ارزیاب‌ها</a> استفاده کنید.
      </p>
    </div>
  );
}
