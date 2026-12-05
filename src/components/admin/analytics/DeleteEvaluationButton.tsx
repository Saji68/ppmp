'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

/**
 * حذف یک نظر. تأیید دو مرحله‌ای است تا با یک کلیک اشتباه دادهٔ ثبت‌شده از بین نرود.
 * پس از حذف، تخصیص مربوطه دوباره «تکمیل نشده» می‌شود.
 */
export default function DeleteEvaluationButton({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/evaluations/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'حذف انجام نشد.');
        setBusy(false);
        return;
      }
      router.refresh();
    } catch {
      setError('ارتباط با سرور برقرار نشد.');
      setBusy(false);
    }
  }

  if (error) return <span className="small" style={{ color: 'var(--lo)' }}>{error}</span>;

  if (!confirming) {
    return (
      <button
        type="button"
        className="btn sm ghost"
        onClick={() => setConfirming(true)}
        title={`حذف نظر دربارهٔ ${name}`}
      >
        حذف
      </button>
    );
  }

  return (
    <span className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
      <button type="button" className="btn sm danger" onClick={remove} disabled={busy}>
        {busy ? '…' : 'تأیید حذف'}
      </button>
      <button type="button" className="btn sm ghost" onClick={() => setConfirming(false)} disabled={busy}>
        انصراف
      </button>
    </span>
  );
}
