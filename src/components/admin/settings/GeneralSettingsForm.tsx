'use client';

import { useState } from 'react';

export interface GeneralSettingsValues {
  orgName: string;
  baseUrl: string;
  finishMessage: string;
}

/** فرم تنظیمات عمومی سامانه — نام سازمان، آدرس پایه، متن پیام پایان فرم */
export default function GeneralSettingsForm({ initial }: { initial: GeneralSettingsValues }) {
  const [values, setValues] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  function set<K extends keyof GeneralSettingsValues>(key: K, v: GeneralSettingsValues[K]) {
    setValues((prev) => ({ ...prev, [key]: v }));
    setSaved(false);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(values),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) throw new Error(data?.error || 'ارتباط با سرور برقرار نشد.');
      setSaved(true);
    } catch (e2) {
      setError(e2 instanceof Error ? e2.message : 'ارتباط با سرور برقرار نشد.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <div className="field">
        <label htmlFor="s-orgname">نام سازمان</label>
        <input
          id="s-orgname"
          className="input"
          value={values.orgName}
          onChange={(e) => set('orgName', e.target.value)}
          maxLength={200}
        />
      </div>
      <div className="field">
        <label htmlFor="s-baseurl">آدرس پایهٔ سامانه</label>
        <input
          id="s-baseurl"
          className="input"
          value={values.baseUrl}
          onChange={(e) => set('baseUrl', e.target.value)}
          maxLength={300}
          dir="ltr"
          placeholder="https://example.org"
        />
        <span className="hint">آدرس کامل سایت، مانند https://evaluation.example.com، بدون /admin. اگر خالی باشد از تنظیم سرور خوانده می‌شود. در نسخهٔ آنلاین localhost مجاز نیست.</span>
      </div>
      <div className="field">
        <label htmlFor="s-finish">متن پیام پایان فرم</label>
        <textarea
          id="s-finish"
          className="textarea"
          value={values.finishMessage}
          onChange={(e) => set('finishMessage', e.target.value)}
          maxLength={2000}
          rows={3}
        />
        <span className="hint">پس از ثبت موفق نظرها، همین متن به شرکت‌کننده نشان داده می‌شود.</span>
      </div>

      {error ? (
        <div className="notice err" role="alert">
          {error}
        </div>
      ) : null}
      {saved ? <div className="notice info">تغییرات ذخیره شد.</div> : null}

      <div className="row">
        <button type="submit" className="btn primary" disabled={busy}>
          {busy ? 'در حال ذخیره…' : 'ذخیرهٔ تنظیمات'}
        </button>
      </div>
    </form>
  );
}
