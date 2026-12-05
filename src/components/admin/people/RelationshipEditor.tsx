'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { fa } from '@/lib/format';
import PersonPicker from './PersonPicker';

export interface RelPerson {
  relationshipId: string;
  id: string;
  fullName: string;
  personnelCode: string | null;
  orgUnitName: string | null;
}

interface RelationshipEditorProps {
  employeeId: string;
  manager: RelPerson | null;
  stakeholders: RelPerson[];
}

/** مدیریت رابطهٔ ارزیابی یک فرد: مدیر مستقیم (تکی) و ذی‌نفعان (چندتایی) */
export default function RelationshipEditor({ employeeId, manager, stakeholders }: RelationshipEditorProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newStakeholderId, setNewStakeholderId] = useState<string | null>(null);

  async function call(url: string, method: string, body?: unknown) {
    const res = await fetch(url, {
      method,
      headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({ ok: false, error: 'پاسخ نامعتبر از سرور دریافت شد.' }));
    if (!res.ok || !data.ok) throw new Error(data.error || 'انجام عملیات ناموفق بود.');
    return data.data;
  }

  /** تغییر مدیر مستقیم = حذف رابطهٔ قبلی (اگر بود) + ثبت رابطهٔ تازه */
  async function setManager(id: string | null) {
    if (id === (manager?.id ?? null)) return;
    setBusy(true);
    setError(null);
    try {
      if (manager) await call(`/api/admin/relationships/${manager.relationshipId}`, 'DELETE');
      if (id) await call('/api/admin/relationships', 'POST', { evaluatorId: id, targetId: employeeId, type: 'MANAGER' });
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطای غیرمنتظره رخ داد.');
    } finally {
      setBusy(false);
    }
  }

  async function addStakeholder(id: string) {
    setBusy(true);
    setError(null);
    try {
      await call('/api/admin/relationships', 'POST', { evaluatorId: id, targetId: employeeId, type: 'STAKEHOLDER' });
      setNewStakeholderId(null);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطای غیرمنتظره رخ داد.');
    } finally {
      setBusy(false);
    }
  }

  async function removeStakeholder(relationshipId: string) {
    setBusy(true);
    setError(null);
    try {
      await call(`/api/admin/relationships/${relationshipId}`, 'DELETE');
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطای غیرمنتظره رخ داد.');
    } finally {
      setBusy(false);
    }
  }

  const stakeholderIds = stakeholders.map((s) => s.id);

  return (
    <div className="panel">
      <h3>روابط ارزیابی این فرد</h3>

      <div className="field">
        <label>مدیر مستقیم</label>
        <PersonPicker
          value={manager?.id ?? null}
          onChange={(id) => setManager(id)}
          exclude={[employeeId]}
          placeholder="جست‌وجوی مدیر مستقیم…"
          disabled={busy}
        />
        <p className="hint">انتخاب فرد تازه، مدیر مستقیم قبلی را جایگزین می‌کند.</p>
      </div>

      <div className="field">
        <label>ذی‌نفعان</label>
        {stakeholders.length === 0 ? (
          <p className="hint">هنوز ذی‌نفعی برای این فرد ثبت نشده است.</p>
        ) : (
          stakeholders.map((s) => (
            <div className="pickrow" key={s.relationshipId}>
              <div>
                <div className="nm">{s.fullName}</div>
                <div className="meta">
                  {[s.personnelCode ? `کد ${fa(s.personnelCode)}` : null, s.orgUnitName].filter(Boolean).join(' • ') || '—'}
                </div>
              </div>
              <div className="st">
                <button
                  type="button"
                  className="btn sm danger"
                  disabled={busy}
                  onClick={() => removeStakeholder(s.relationshipId)}
                >
                  حذف
                </button>
              </div>
            </div>
          ))
        )}
        <div className="mt8">
          <PersonPicker
            value={newStakeholderId}
            onChange={(id) => {
              setNewStakeholderId(id);
              if (id) addStakeholder(id);
            }}
            exclude={[employeeId, ...(manager ? [manager.id] : []), ...stakeholderIds]}
            placeholder="افزودن ذی‌نفع تازه…"
            disabled={busy}
          />
        </div>
      </div>

      {error ? (
        <div className="notice err" role="alert">
          {error}
        </div>
      ) : null}
    </div>
  );
}
