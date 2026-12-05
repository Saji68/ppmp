'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { fa } from '@/lib/format';

export interface EmployeeFormOrgUnit {
  id: string;
  name: string;
}

export interface EmployeeFormEmployee {
  id: string;
  fullName: string;
  personnelCode: string | null;
  position: string | null;
  orgUnitId: string | null;
  email: string | null;
  note: string | null;
  active: boolean;
  archivedAt: string | null;
  /** تعداد ارزیابی‌هایی که این فرد در آن‌ها ارزیاب یا ارزیابی‌شونده بوده — فقط برای نمایش راهنما */
  evaluationCount?: number;
}

interface EmployeeFormProps {
  mode: 'create' | 'edit';
  orgUnits: EmployeeFormOrgUnit[];
  employee?: EmployeeFormEmployee;
}

/** فرم افزودن/ویرایش فرد؛ در حالت ویرایش، عملیات غیرفعال‌کردن و آرشیو/حذف را هم دارد */
export default function EmployeeForm({ mode, orgUnits: initialOrgUnits, employee }: EmployeeFormProps) {
  const router = useRouter();

  const [fullName, setFullName] = useState(employee?.fullName ?? '');
  const [personnelCode, setPersonnelCode] = useState(employee?.personnelCode ?? '');
  const [position, setPosition] = useState(employee?.position ?? '');
  const [orgUnitId, setOrgUnitId] = useState(employee?.orgUnitId ?? '');
  const [email, setEmail] = useState(employee?.email ?? '');
  const [note, setNote] = useState(employee?.note ?? '');
  const [active, setActive] = useState(employee?.active ?? true);

  const [orgUnits, setOrgUnits] = useState(initialOrgUnits);
  const [addingUnit, setAddingUnit] = useState(false);
  const [newUnitName, setNewUnitName] = useState('');
  const [unitBusy, setUnitBusy] = useState(false);
  const [unitError, setUnitError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const payload = {
        fullName: fullName.trim(),
        personnelCode: personnelCode.trim() || null,
        position: position.trim() || null,
        orgUnitId: orgUnitId || null,
        email: email.trim() || null,
        note: note.trim() || null,
        active,
      };
      const url = mode === 'create' ? '/api/admin/employees' : `/api/admin/employees/${employee!.id}`;
      const method = mode === 'create' ? 'POST' : 'PATCH';
      const res = await fetch(url, {
        method,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'ثبت اطلاعات ناموفق بود.');
        setBusy(false);
        return;
      }
      if (mode === 'create') {
        router.push(`/admin/employees/${data.data.employee.id}`);
        router.refresh();
      } else {
        setNotice('تغییرات ذخیره شد.');
        setBusy(false);
        router.refresh();
      }
    } catch {
      setError('ارتباط با سرور برقرار نشد.');
      setBusy(false);
    }
  }

  async function addOrgUnit() {
    const name = newUnitName.trim();
    if (!name) return;
    setUnitBusy(true);
    setUnitError(null);
    try {
      const res = await fetch('/api/admin/org-units', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setUnitError(data.error || 'افزودن واحد سازمانی ناموفق بود.');
        setUnitBusy(false);
        return;
      }
      const unit = data.data.orgUnit as EmployeeFormOrgUnit;
      setOrgUnits((prev) => [...prev, unit].sort((a, b) => a.name.localeCompare(b.name, 'fa')));
      setOrgUnitId(unit.id);
      setNewUnitName('');
      setAddingUnit(false);
      setUnitBusy(false);
    } catch {
      setUnitError('ارتباط با سرور برقرار نشد.');
      setUnitBusy(false);
    }
  }

  async function toggleActive() {
    if (!employee) return;
    setActionBusy(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/admin/employees/${employee.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ active: !active }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setActionError(data.error || 'انجام عملیات ناموفق بود.');
        setActionBusy(false);
        return;
      }
      setActive(!active);
      setActionBusy(false);
      router.refresh();
    } catch {
      setActionError('ارتباط با سرور برقرار نشد.');
      setActionBusy(false);
    }
  }

  async function archiveEmployee() {
    if (!employee) return;
    if (!window.confirm('از آرشیو/حذف این فرد مطمئن هستید؟ در صورت نیاز به بازگشت، به‌جای آن می‌توانید او را غیرفعال کنید.')) {
      return;
    }
    setActionBusy(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/admin/employees/${employee.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setActionError(data.error || 'حذف انجام نشد.');
        setActionBusy(false);
        return;
      }
      router.push('/admin/employees');
      router.refresh();
    } catch {
      setActionError('ارتباط با سرور برقرار نشد.');
      setActionBusy(false);
    }
  }

  return (
    <>
      <div className="panel">
        <h3>{mode === 'create' ? 'اطلاعات فرد تازه' : 'ویرایش اطلاعات فرد'}</h3>
        <form onSubmit={submit}>
          <div className="field">
            <label htmlFor="fullName">
              نام کامل <span className="req">*</span>
            </label>
            <input
              id="fullName"
              className="input"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
              maxLength={200}
            />
          </div>

          <div className="row" style={{ alignItems: 'flex-start' }}>
            <div className="field" style={{ flex: 1 }}>
              <label htmlFor="personnelCode">کد پرسنلی</label>
              <input
                id="personnelCode"
                className="input"
                value={personnelCode}
                onChange={(e) => setPersonnelCode(e.target.value)}
                dir="ltr"
                style={{ textAlign: 'left' }}
                maxLength={50}
              />
            </div>
            <div className="field" style={{ flex: 1 }}>
              <label htmlFor="position">سمت</label>
              <input id="position" className="input" value={position} onChange={(e) => setPosition(e.target.value)} maxLength={200} />
            </div>
          </div>

          <div className="field">
            <label htmlFor="orgUnitId">واحد سازمانی</label>
            <div className="row">
              <select
                id="orgUnitId"
                className="select"
                value={orgUnitId}
                onChange={(e) => setOrgUnitId(e.target.value)}
                style={{ flex: 1 }}
              >
                <option value="">— بدون واحد —</option>
                {orgUnits.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
              <button type="button" className="btn sm" onClick={() => setAddingUnit((v) => !v)}>
                {addingUnit ? 'انصراف' : '+ واحد جدید'}
              </button>
            </div>
            {addingUnit ? (
              <div className="row mt8">
                <input
                  className="input"
                  placeholder="نام واحد سازمانی تازه"
                  value={newUnitName}
                  onChange={(e) => setNewUnitName(e.target.value)}
                  style={{ flex: 1 }}
                />
                <button
                  type="button"
                  className="btn primary sm"
                  onClick={addOrgUnit}
                  disabled={unitBusy || !newUnitName.trim()}
                >
                  افزودن
                </button>
              </div>
            ) : null}
            {unitError ? <div className="err">{unitError}</div> : null}
          </div>

          <div className="field">
            <label htmlFor="email">ایمیل</label>
            <input
              id="email"
              type="email"
              className="input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              dir="ltr"
              style={{ textAlign: 'left' }}
              maxLength={200}
            />
          </div>

          <div className="field">
            <label htmlFor="note">یادداشت</label>
            <textarea id="note" className="textarea" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} />
          </div>

          <div className="field">
            <label className="row" style={{ gap: 8, cursor: 'pointer' }}>
              <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
              <span>کارمند فعال است</span>
            </label>
          </div>

          {error ? (
            <div className="notice err" role="alert">
              {error}
            </div>
          ) : null}
          {notice ? <div className="notice info">{notice}</div> : null}

          <div className="row mt14">
            <button type="submit" className="btn primary" disabled={busy}>
              {busy ? 'در حال ثبت…' : mode === 'create' ? 'ثبت فرد' : 'ذخیرهٔ تغییرات'}
            </button>
          </div>
        </form>
      </div>

      {mode === 'edit' && employee ? (
        <div className="panel mt14">
          <h3>عملیات</h3>
          <p className="hint">
            {employee.evaluationCount
              ? `این فرد ${fa(employee.evaluationCount)} سابقهٔ ارزیابی (به‌عنوان ارزیاب یا فرد ارزیابی‌شونده) دارد؛ به همین دلیل امکان حذف کامل او وجود ندارد.`
              : 'این فرد هنوز سابقهٔ ارزیابی ندارد.'}
          </p>
          <div className="row">
            <button type="button" className="btn" onClick={toggleActive} disabled={actionBusy}>
              {active ? 'غیرفعال‌کردن' : 'فعال‌سازی'}
            </button>
            <button type="button" className="btn danger" onClick={archiveEmployee} disabled={actionBusy}>
              آرشیو / حذف
            </button>
          </div>
          {actionError ? (
            <div className="notice err" role="alert">
              {actionError}
            </div>
          ) : null}
          {employee.archivedAt ? <div className="notice plain mt8">این فرد پیش‌تر آرشیو شده است.</div> : null}
        </div>
      ) : null}
    </>
  );
}
