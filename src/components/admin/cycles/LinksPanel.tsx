'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { fa } from '@/lib/format';

export interface LinkRow {
  id: string;
  type: 'PUBLIC' | 'PERSONAL';
  token: string;
  label: string;
  evaluatorName: string | null;
  active: boolean;
  usedCount: number;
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

/** ساخت/فعال‌سازی/حذف لینک‌های عمومی و اختصاصیِ ارزیابی، با کپی سریع آدرس کامل */
export default function LinksPanel({
  cycleId,
  baseUrl,
  links,
  hasEvaluators,
}: {
  cycleId: string;
  baseUrl: string;
  links: LinkRow[];
  hasEvaluators: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function copy(id: string, token: string) {
    const url = `${baseUrl}/evaluate/${token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1600);
    } catch {
      setError('کپی خودکار ممکن نشد؛ لینک را به‌صورت دستی انتخاب و کپی کنید.');
    }
  }

  async function createPublic() {
    setBusy('__public__');
    setError(null);
    setNotice(null);
    try {
      await call('/api/admin/links', 'POST', { cycleId, type: 'PUBLIC' });
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ساخت لینک عمومی ناموفق بود.');
    } finally {
      setBusy(null);
    }
  }

  async function createBulkPersonal() {
    setBusy('__bulk__');
    setError(null);
    setNotice(null);
    try {
      const data = await call('/api/admin/links', 'POST', { cycleId, type: 'PERSONAL', bulk: true });
      setNotice(`${fa(data.created)} لینک اختصاصی تازه ساخته شد (${fa(data.skipped)} ارزیاب پیش‌تر لینک داشت).`);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ساخت لینک‌های اختصاصی ناموفق بود.');
    } finally {
      setBusy(null);
    }
  }

  async function toggleActive(id: string, active: boolean) {
    setBusy(id);
    setError(null);
    try {
      await call(`/api/admin/links/${id}`, 'PATCH', { active });
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'به‌روزرسانی ناموفق بود.');
    } finally {
      setBusy(null);
    }
  }

  async function removeLink(id: string) {
    if (!confirm('این لینک حذف شود؟ پس از حذف، لینک دیگر کار نخواهد کرد.')) return;
    setBusy(id);
    setError(null);
    try {
      await call(`/api/admin/links/${id}`, 'DELETE');
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'حذف ناموفق بود.');
    } finally {
      setBusy(null);
    }
  }

  const publicLinks = links.filter((l) => l.type === 'PUBLIC');
  const personalLinks = links.filter((l) => l.type === 'PERSONAL');

  function renderRow(l: LinkRow) {
    const url = `${baseUrl}/evaluate/${l.token}`;
    return (
      <div className="panel" key={l.id} style={{ marginBottom: 10 }}>
        <div className="row">
          <b>{l.label}</b>
          <span className={`tag ${l.active ? 't-ok' : 't-mute'}`}>{l.active ? 'فعال' : 'غیرفعال'}</span>
          <span className="muted small">استفاده‌شده: {fa(l.usedCount)} بار</span>
          <span className="spacer" />
          <label className="row" style={{ gap: 6 }}>
            <input
              type="checkbox"
              checked={l.active}
              disabled={busy === l.id}
              onChange={(e) => toggleActive(l.id, e.target.checked)}
            />
            فعال
          </label>
          <button className="btn sm danger" type="button" disabled={busy === l.id} onClick={() => removeLink(l.id)}>
            حذف
          </button>
        </div>
        <div className="copybox mt8">
          <code>{url}</code>
          <button className="btn sm" type="button" onClick={() => copy(l.id, l.token)}>
            {copiedId === l.id ? 'کپی شد ✓' : 'کپی'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="panel">
        <h3>لینک عمومی ارزیابی</h3>
        <p className="hint">هر کسی که این لینک را داشته باشد می‌تواند بدون ورود، ارزیابی خود را ثبت کند.</p>
        <button className="btn primary" type="button" onClick={createPublic} disabled={busy === '__public__'}>
          {busy === '__public__' ? 'در حال ساخت…' : 'ساخت لینک عمومی تازه'}
        </button>
      </div>

      {error ? (
        <div className="notice err mt14" role="alert">
          {error}
        </div>
      ) : null}
      {notice ? <div className="notice info mt14">{notice}</div> : null}

      <div className="mt14">
        {publicLinks.length ? (
          publicLinks.map(renderRow)
        ) : (
          <div className="panel">
            <p className="empty">هنوز لینک عمومی‌ای برای این دوره ساخته نشده است.</p>
          </div>
        )}
      </div>

      <div className="panel mt20">
        <h3>لینک‌های اختصاصی ارزیاب‌ها</h3>
        <p className="hint">
          هر ارزیاب با لینک اختصاصی خودش مستقیماً به فهرست ارزیابی‌های خود می‌رسد، بدون نیاز به جست‌وجوی نام.
        </p>
        <button
          className="btn primary"
          type="button"
          onClick={createBulkPersonal}
          disabled={busy === '__bulk__' || !hasEvaluators}
        >
          {busy === '__bulk__' ? 'در حال ساخت…' : 'ساخت لینک اختصاصی برای همهٔ ارزیاب‌ها'}
        </button>
        {!hasEvaluators ? (
          <p className="hint">برای ساخت لینک اختصاصی، ابتدا از تب «شرکت‌کنندگان» دست‌کم یک ارزیاب اضافه کنید.</p>
        ) : null}
      </div>

      <div className="mt14">
        {personalLinks.length ? (
          personalLinks.map(renderRow)
        ) : (
          <div className="panel">
            <p className="empty">هنوز لینک اختصاصی‌ای ساخته نشده است.</p>
          </div>
        )}
      </div>
    </div>
  );
}
