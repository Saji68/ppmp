'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { DECISION_LABEL, pct } from '@/lib/format';
import type { DecisionStatusValue } from '@/db/schema';

const DECISION_ORDER: DecisionStatusValue[] = ['NONE', 'APPROVED_MANAGER', 'APPROVED_CALIBRATION', 'CHANGED'];

export interface DecisionCellProps {
  cycleId: string;
  employeeId: string;
  personName: string;
  /** نمرهٔ نهاییِ محاسبه‌شده (وزنی) — مبنای نمایش برای دو وضعیت تأییدشده */
  final: number | null;
  initialStatus: DecisionStatusValue;
  initialApprovedScore: number | null;
}

function isValidScore(v: string): number | null {
  if (v.trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
}

/**
 * دو ستون «وضعیت نمرهٔ نهایی» و «نمرهٔ تأییدشده» در جدول تحلیل. انتخاب هر
 * وضعیت (به‌جز «تغییر کرده») بلافاصله ذخیره می‌شود؛ برای «تغییر کرده» بعد از
 * واردکردن عددی معتبر (با کمی تأخیر) ذخیره می‌شود. پس از هر ذخیره موفق، کل
 * صفحه به‌روزرسانی می‌شود تا جمع‌بندی‌ها (شمار تعیین‌تکلیف‌شده‌ها، تب توزیع) با
 * دیتابیس هم‌خوان بمانند.
 */
export default function DecisionCell({
  cycleId,
  employeeId,
  personName,
  final: finalScore,
  initialStatus,
  initialApprovedScore,
}: DecisionCellProps) {
  const router = useRouter();
  const [status, setStatus] = useState<DecisionStatusValue>(initialStatus);
  const [scoreInput, setScoreInput] = useState(initialApprovedScore === null ? '' : String(initialApprovedScore));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const approved =
    status === 'CHANGED'
      ? isValidScore(scoreInput)
      : status === 'APPROVED_MANAGER' || status === 'APPROVED_CALIBRATION'
        ? finalScore
        : null;

  async function save(nextStatus: DecisionStatusValue, nextScore: number | null) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/decisions', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ cycleId, employeeId, status: nextStatus, approvedScore: nextScore }),
      });
      const data = await res.json().catch(() => ({ ok: false, error: 'پاسخ نامعتبر از سرور.' }));
      if (!res.ok || !data.ok) {
        setError(data.error || 'ذخیرهٔ تصمیم ناموفق بود.');
        return;
      }
      router.refresh();
    } catch {
      setError('ارتباط با سرور برقرار نشد.');
    } finally {
      setSaving(false);
    }
  }

  function onStatusChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const next = e.target.value as DecisionStatusValue;
    setStatus(next);
    setError(null);
    if (next !== 'CHANGED') {
      save(next, null);
      return;
    }
    const n = isValidScore(scoreInput);
    if (n !== null) save(next, n);
  }

  function onScoreChange(e: React.ChangeEvent<HTMLInputElement>) {
    const v = e.target.value;
    setScoreInput(v);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      const n = isValidScore(v);
      if (n !== null) save('CHANGED', n);
    }, 500);
  }

  return (
    <>
      <td className="dec" onClick={(e) => e.stopPropagation()}>
        <select
          className="select"
          style={{ maxWidth: 210 }}
          value={status}
          onChange={onStatusChange}
          aria-label={`وضعیت نمرهٔ نهایی ${personName}`}
        >
          {DECISION_ORDER.map((s) => (
            <option key={s} value={s}>
              {DECISION_LABEL[s]}
            </option>
          ))}
        </select>
        {status === 'CHANGED' ? (
          <input
            type="number"
            className="input mt8"
            style={{ maxWidth: 210 }}
            min={0}
            max={100}
            step={1}
            value={scoreInput}
            onChange={onScoreChange}
            placeholder="درصد (۰ تا ۱۰۰)"
            aria-label={`نمرهٔ نهایی تأییدشدهٔ ${personName} بر حسب درصد`}
          />
        ) : null}
        {error ? (
          <div className="err" role="alert">
            {error}
          </div>
        ) : null}
      </td>
      <td className="num" onClick={(e) => e.stopPropagation()}>
        <span className={`finalv ${approved === null ? 'off' : status === 'CHANGED' ? 'changed' : 'okv'}`}>
          {approved === null ? '—' : pct(approved)}
        </span>
        {saving ? <div className="small muted">در حال ذخیره…</div> : null}
      </td>
    </>
  );
}
