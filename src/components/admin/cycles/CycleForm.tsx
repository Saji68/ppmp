'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

interface CloneOption {
  id: string;
  title: string;
  code: string;
}

/** فرم ایجاد دورهٔ تازه، با امکان ساخت از روی یک دورهٔ قبلی (کپی سوال‌ها و شرکت‌کنندگان) */
export default function CycleForm({
  cycles,
  defaultCloneFrom,
}: {
  cycles: CloneOption[];
  defaultCloneFrom?: string | null;
}) {
  const router = useRouter();
  const [cloneFrom, setCloneFrom] = useState(defaultCloneFrom || '');
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [jalaliYear, setJalaliYear] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [deadline, setDeadline] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/cycles', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          cloneFrom: cloneFrom || undefined,
          title,
          code,
          description: description || undefined,
          jalaliYear: Number(jalaliYear),
          startDate,
          endDate,
          deadline: deadline || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'ایجاد دوره ناموفق بود.');
        setBusy(false);
        return;
      }
      router.push(`/admin/cycles/${data.data.id}`);
      router.refresh();
    } catch {
      setError('ارتباط با سرور برقرار نشد.');
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="panel">
      {cycles.length ? (
        <div className="field">
          <label htmlFor="cloneFrom">ساخت از روی دورهٔ قبلی (اختیاری)</label>
          <select
            id="cloneFrom"
            className="select"
            value={cloneFrom}
            onChange={(e) => setCloneFrom(e.target.value)}
          >
            <option value="">— بدون کپی؛ دورهٔ تازه با سوال‌های پیش‌فرض —</option>
            {cycles.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title} ({c.code})
              </option>
            ))}
          </select>
          <span className="hint">
            در صورت انتخاب، سوال‌ها، گزینه‌ها و شرکت‌کنندگان از دورهٔ انتخابی کپی می‌شوند و دورهٔ تازه در وضعیت
            «پیش‌نویس» ساخته می‌شود؛ سایر تنظیمات را می‌توانید بعداً از تب «تنظیمات» تغییر دهید.
          </span>
        </div>
      ) : null}

      <div className="grid2">
        <div className="field">
          <label htmlFor="title">
            عنوان دوره <span className="req">*</span>
          </label>
          <input
            id="title"
            className="input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            maxLength={200}
            placeholder="مثلاً پاییز ۱۴۰۵"
          />
        </div>
        <div className="field">
          <label htmlFor="code">
            کد دوره <span className="req">*</span>
          </label>
          <input
            id="code"
            className="input"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            required
            maxLength={60}
            placeholder="مثلاً fall-1405"
          />
          <span className="hint">کدی یکتا برای شناسایی دوره؛ نمی‌تواند تکراری باشد.</span>
        </div>
      </div>

      <div className="field">
        <label htmlFor="description">توضیح (اختیاری)</label>
        <textarea
          id="description"
          className="textarea"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={2000}
        />
      </div>

      <div className="grid3">
        <div className="field">
          <label htmlFor="jalaliYear">
            سال شمسی <span className="req">*</span>
          </label>
          <input
            id="jalaliYear"
            className="input"
            value={jalaliYear}
            onChange={(e) => setJalaliYear(e.target.value)}
            required
            inputMode="numeric"
            placeholder="۱۴۰۵"
          />
        </div>
        <div className="field">
          <label htmlFor="startDate">
            تاریخ شروع <span className="req">*</span>
          </label>
          <input
            id="startDate"
            className="input"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            required
            placeholder="۱۴۰۵/۰۴/۰۱"
          />
        </div>
        <div className="field">
          <label htmlFor="endDate">
            تاریخ پایان <span className="req">*</span>
          </label>
          <input
            id="endDate"
            className="input"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            required
            placeholder="۱۴۰۵/۰۶/۳۱"
          />
        </div>
      </div>

      <div className="field">
        <label htmlFor="deadline">مهلت ثبت نظر (اختیاری)</label>
        <input
          id="deadline"
          className="input"
          value={deadline}
          onChange={(e) => setDeadline(e.target.value)}
          placeholder="۱۴۰۵/۰۶/۳۱"
        />
        <span className="hint">تاریخ‌ها را به شکل شمسی مانند ۱۴۰۵/۰۴/۰۱ وارد کنید.</span>
      </div>

      {error ? (
        <div className="notice err" role="alert">
          {error}
        </div>
      ) : null}

      <div className="row mt14">
        <button className="btn primary" type="submit" disabled={busy}>
          {busy ? 'در حال ایجاد…' : 'ایجاد دوره'}
        </button>
        <button className="btn ghost" type="button" onClick={() => router.push('/admin/cycles')} disabled={busy}>
          انصراف
        </button>
      </div>
    </form>
  );
}
