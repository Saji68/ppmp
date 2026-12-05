'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import PersonPicker from '@/components/admin/people/PersonPicker';

export interface ParticipantRow {
  employeeId: string;
  fullName: string;
  position: string | null;
  orgUnit: string | null;
  evaluatedInCycle: boolean;
  evaluatorInCycle: boolean;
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

/** مدیریت شرکت‌کنندگان یک دوره: افزودن/حذف فرد، افزودن همگانی، تغییر پرچم ارزیابی‌شونده/ارزیاب */
export default function ParticipantsEditor({
  cycleId,
  participants,
}: {
  cycleId: string;
  participants: ParticipantRow[];
}) {
  const router = useRouter();
  const [picked, setPicked] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const base = `/api/admin/cycles/${cycleId}/participants`;

  async function addOne(employeeId: string) {
    setBusy(employeeId);
    setError(null);
    try {
      await call(base, 'POST', { employeeId });
      setPicked(null);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'افزودن شرکت‌کننده ناموفق بود.');
    } finally {
      setBusy(null);
    }
  }

  async function addAll() {
    setBusy('__all__');
    setError(null);
    try {
      await call(base, 'POST', { all: true });
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'افزودن همگانی ناموفق بود.');
    } finally {
      setBusy(null);
    }
  }

  async function remove(employeeId: string) {
    if (!confirm('این فرد از شرکت‌کنندگان این دوره حذف شود؟')) return;
    setBusy(employeeId);
    setError(null);
    try {
      await call(base, 'DELETE', { employeeId });
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'حذف ناموفق بود.');
    } finally {
      setBusy(null);
    }
  }

  async function toggleFlag(employeeId: string, flag: 'evaluatedInCycle' | 'evaluatorInCycle', value: boolean) {
    setBusy(employeeId);
    setError(null);
    try {
      await call(base, 'PATCH', { employeeId, [flag]: value });
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ذخیره ناموفق بود.');
    } finally {
      setBusy(null);
    }
  }

  const excludeIds = participants.map((p) => p.employeeId);

  return (
    <div className="panel">
      <h3>شرکت‌کنندگان این دوره</h3>
      <p className="hint">
        شرکت‌کننده می‌تواند ارزیابی‌شونده باشد، ارزیاب باشد، یا هر دو. برای تولید خودکار تخصیص‌ها، ابتدا افراد لازم
        را اینجا اضافه کنید.
      </p>

      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div style={{ minWidth: 260, flex: 1 }}>
          <PersonPicker
            value={picked}
            onChange={(id) => {
              setPicked(id);
              if (id) addOne(id);
            }}
            exclude={excludeIds}
            placeholder="جست‌وجوی فرد برای افزودن…"
          />
        </div>
        <button className="btn" type="button" onClick={addAll} disabled={busy === '__all__'}>
          {busy === '__all__' ? 'در حال افزودن…' : 'افزودن همهٔ کارکنان فعال'}
        </button>
      </div>

      {error ? (
        <div className="notice err" role="alert">
          {error}
        </div>
      ) : null}

      <div className="tablewrap mt14">
        <table>
          <thead>
            <tr>
              <th>نام</th>
              <th>سمت</th>
              <th>واحد سازمانی</th>
              <th className="num">ارزیابی‌شونده</th>
              <th className="num">ارزیاب</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {participants.length ? (
              participants.map((p) => (
                <tr key={p.employeeId}>
                  <td className="nm">{p.fullName}</td>
                  <td>{p.position || '—'}</td>
                  <td>{p.orgUnit || '—'}</td>
                  <td className="num">
                    <input
                      type="checkbox"
                      checked={p.evaluatedInCycle}
                      disabled={busy === p.employeeId}
                      onChange={(e) => toggleFlag(p.employeeId, 'evaluatedInCycle', e.target.checked)}
                    />
                  </td>
                  <td className="num">
                    <input
                      type="checkbox"
                      checked={p.evaluatorInCycle}
                      disabled={busy === p.employeeId}
                      onChange={(e) => toggleFlag(p.employeeId, 'evaluatorInCycle', e.target.checked)}
                    />
                  </td>
                  <td className="num">
                    <button
                      className="btn sm danger"
                      type="button"
                      disabled={busy === p.employeeId}
                      onClick={() => remove(p.employeeId)}
                    >
                      حذف
                    </button>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={6} className="empty">
                  هنوز هیچ شرکت‌کننده‌ای به این دوره اضافه نشده است. از جعبهٔ جست‌وجوی بالا فرد اضافه کنید، یا همهٔ
                  کارکنان فعال را یک‌جا اضافه کنید.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
