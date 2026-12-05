'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { DEFAULT_THRESHOLDS } from '@/lib/analytics/compute';
import { fa, num } from '@/lib/format';

type Status = 'DRAFT' | 'ACTIVE' | 'CLOSED';
type Anonymity = 'NAMED' | 'ANONYMOUS';

export interface ThresholdOverrides {
  hiMean?: number | null;
  hiMin?: number | null;
  loMaxScore?: number | null;
  gapMgrStk?: number | null;
  minVotes?: number | null;
  leniency?: number | null;
}

/** دادهٔ سریال‌پذیر — تاریخ‌ها از پیش به رشتهٔ شمسی تبدیل شده‌اند */
export interface CycleSettingsData {
  id: string;
  title: string;
  code: string;
  description: string;
  jalaliYear: number;
  startDate: string;
  endDate: string;
  deadline: string;
  status: Status;
  anonymity: Anonymity;
  allowDuplicate: boolean;
  allowSelfEvaluation: boolean;
  publicLinkEnabled: boolean;
  weightManager: number;
  weightStakeholder: number;
  thresholds: ThresholdOverrides | null;
}

const STATUS_OPTIONS: { value: Status; label: string }[] = [
  { value: 'DRAFT', label: 'پیش‌نویس' },
  { value: 'ACTIVE', label: 'فعال' },
  { value: 'CLOSED', label: 'بسته‌شده' },
];

const THRESHOLD_FIELDS: { key: keyof ThresholdOverrides; label: string }[] = [
  { key: 'hiMean', label: `آستانهٔ نمرهٔ بالای مشکوک — میانگین (پیش‌فرض ${fa(DEFAULT_THRESHOLDS.hiMean)})` },
  { key: 'hiMin', label: `آستانهٔ نمرهٔ بالای مشکوک — کمینه (پیش‌فرض ${fa(DEFAULT_THRESHOLDS.hiMin)})` },
  { key: 'loMaxScore', label: `آستانهٔ نمرهٔ پایین — بیشینه (پیش‌فرض ${fa(DEFAULT_THRESHOLDS.loMaxScore)})` },
  { key: 'gapMgrStk', label: `آستانهٔ اختلاف مدیر و ذی‌نفعان (پیش‌فرض ${fa(DEFAULT_THRESHOLDS.gapMgrStk)})` },
  { key: 'minVotes', label: `حداقل تعداد نظر برای تگ‌گذاری (پیش‌فرض ${fa(DEFAULT_THRESHOLDS.minVotes)})` },
  { key: 'leniency', label: `آستانهٔ سهل‌گیری/سخت‌گیری ارزیاب (پیش‌فرض ${fa(DEFAULT_THRESHOLDS.leniency)})` },
];

/** فرم کامل تنظیمات دوره — همیشه همهٔ مقادیر را با هم ذخیره می‌کند */
export default function CycleSettingsForm({ cycle }: { cycle: CycleSettingsData }) {
  const router = useRouter();
  const [title, setTitle] = useState(cycle.title);
  const [code, setCode] = useState(cycle.code);
  const [description, setDescription] = useState(cycle.description);
  const [jalaliYear, setJalaliYear] = useState(String(cycle.jalaliYear));
  const [startDate, setStartDate] = useState(cycle.startDate);
  const [endDate, setEndDate] = useState(cycle.endDate);
  const [deadline, setDeadline] = useState(cycle.deadline);
  const [status, setStatus] = useState<Status>(cycle.status);
  const [anonymity, setAnonymity] = useState<Anonymity>(cycle.anonymity);
  const [allowDuplicate, setAllowDuplicate] = useState(cycle.allowDuplicate);
  const [allowSelfEvaluation, setAllowSelfEvaluation] = useState(cycle.allowSelfEvaluation);
  const [publicLinkEnabled, setPublicLinkEnabled] = useState(cycle.publicLinkEnabled);
  const [weightManager, setWeightManager] = useState(String(cycle.weightManager));
  const [weightStakeholder, setWeightStakeholder] = useState(String(cycle.weightStakeholder));
  const [thresholds, setThresholds] = useState<Record<string, string>>(() => {
    const t = cycle.thresholds || {};
    const out: Record<string, string> = {};
    THRESHOLD_FIELDS.forEach((f) => {
      const v = t[f.key];
      out[f.key] = v === null || v === undefined ? '' : String(v);
    });
    return out;
  });
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const weightSum = (Number(weightManager) || 0) + (Number(weightStakeholder) || 0);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);

    const thresholdPayload: Record<string, number | null> = {};
    THRESHOLD_FIELDS.forEach((f) => {
      const raw = thresholds[f.key] ?? '';
      thresholdPayload[f.key] = raw.trim() === '' ? null : Number(raw);
    });

    try {
      const res = await fetch(`/api/admin/cycles/${cycle.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          title,
          code,
          description: description || null,
          jalaliYear: Number(jalaliYear),
          startDate,
          endDate,
          deadline: deadline || null,
          status,
          anonymity,
          allowDuplicate,
          allowSelfEvaluation,
          publicLinkEnabled,
          weightManager: Number(weightManager),
          weightStakeholder: Number(weightStakeholder),
          thresholds: thresholdPayload,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'ذخیرهٔ تنظیمات ناموفق بود.');
        setBusy(false);
        return;
      }
      setNotice('تنظیمات دوره ذخیره شد.');
      setBusy(false);
      router.refresh();
    } catch {
      setError('ارتباط با سرور برقرار نشد.');
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="panel">
      <h3>اطلاعات کلی</h3>
      <div className="grid2">
        <div className="field">
          <label htmlFor="s-title">
            عنوان دوره <span className="req">*</span>
          </label>
          <input id="s-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} />
        </div>
        <div className="field">
          <label htmlFor="s-code">
            کد دوره <span className="req">*</span>
          </label>
          <input id="s-code" className="input" value={code} onChange={(e) => setCode(e.target.value)} required maxLength={60} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="s-desc">توضیح</label>
        <textarea id="s-desc" className="textarea" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} />
      </div>

      <div className="grid3">
        <div className="field">
          <label htmlFor="s-year">
            سال شمسی <span className="req">*</span>
          </label>
          <input id="s-year" className="input" value={jalaliYear} onChange={(e) => setJalaliYear(e.target.value)} required inputMode="numeric" />
        </div>
        <div className="field">
          <label htmlFor="s-start">
            تاریخ شروع <span className="req">*</span>
          </label>
          <input id="s-start" className="input" value={startDate} onChange={(e) => setStartDate(e.target.value)} required placeholder="۱۴۰۵/۰۴/۰۱" />
        </div>
        <div className="field">
          <label htmlFor="s-end">
            تاریخ پایان <span className="req">*</span>
          </label>
          <input id="s-end" className="input" value={endDate} onChange={(e) => setEndDate(e.target.value)} required placeholder="۱۴۰۵/۰۶/۳۱" />
        </div>
      </div>
      <div className="field">
        <label htmlFor="s-deadline">مهلت ثبت نظر</label>
        <input id="s-deadline" className="input" value={deadline} onChange={(e) => setDeadline(e.target.value)} placeholder="۱۴۰۵/۰۶/۳۱" />
        <span className="hint">تاریخ‌ها را به شکل شمسی مانند ۱۴۰۵/۰۴/۰۱ وارد کنید؛ برای حذف مهلت، خالی بگذارید.</span>
      </div>

      <div className="grid2">
        <div className="field">
          <label htmlFor="s-status">وضعیت</label>
          <select id="s-status" className="select" value={status} onChange={(e) => setStatus(e.target.value as Status)}>
            {STATUS_OPTIONS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="s-anon">نمایش نام ارزیاب در گزارش‌ها</label>
          <select id="s-anon" className="select" value={anonymity} onChange={(e) => setAnonymity(e.target.value as Anonymity)}>
            <option value="ANONYMOUS">ناشناس (فقط نوع رابطه نمایش داده شود)</option>
            <option value="NAMED">با نام (نام ارزیاب نمایش داده شود)</option>
          </select>
        </div>
      </div>

      <div className="row mt8">
        <label className="row" style={{ gap: 6 }}>
          <input type="checkbox" checked={allowDuplicate} onChange={(e) => setAllowDuplicate(e.target.checked)} />
          اجازهٔ ثبت مجدد نظر برای یک رابطه
        </label>
        <label className="row" style={{ gap: 6 }}>
          <input
            type="checkbox"
            checked={allowSelfEvaluation}
            onChange={(e) => setAllowSelfEvaluation(e.target.checked)}
          />
          فعال بودن خودارزیابی
        </label>
        <label className="row" style={{ gap: 6 }}>
          <input type="checkbox" checked={publicLinkEnabled} onChange={(e) => setPublicLinkEnabled(e.target.checked)} />
          فعال بودن لینک عمومی
        </label>
      </div>

      <h3 className="mt20">وزن نمرهٔ نهایی</h3>
      <p className="hint">مجموع وزن نمرهٔ مدیر و وزن میانگین ذی‌نفعان باید برابر ۱ باشد.</p>
      <div className="grid2">
        <div className="field">
          <label htmlFor="s-wmgr">وزن نمرهٔ مدیر مستقیم</label>
          <input id="s-wmgr" className="input" value={weightManager} onChange={(e) => setWeightManager(e.target.value)} inputMode="decimal" />
        </div>
        <div className="field">
          <label htmlFor="s-wstk">وزن میانگین ذی‌نفعان</label>
          <input id="s-wstk" className="input" value={weightStakeholder} onChange={(e) => setWeightStakeholder(e.target.value)} inputMode="decimal" />
        </div>
      </div>
      {Math.abs(weightSum - 1) > 0.001 ? (
        <div className="notice err">مجموع وزن‌ها اکنون {num(weightSum, 2)} است؛ باید برابر ۱ شود.</div>
      ) : null}

      <h3 className="mt20">آستانه‌های تگ‌گذاری خودکار (اختیاری)</h3>
      <p className="hint">هر فیلد را خالی بگذارید تا مقدار پیش‌فرض موتور تحلیل استفاده شود.</p>
      <div className="grid3">
        {THRESHOLD_FIELDS.map((f) => (
          <div className="field" key={f.key}>
            <label htmlFor={`th-${f.key}`}>{f.label}</label>
            <input
              id={`th-${f.key}`}
              className="input"
              value={thresholds[f.key] ?? ''}
              onChange={(e) => setThresholds((t) => ({ ...t, [f.key]: e.target.value }))}
              inputMode="decimal"
            />
          </div>
        ))}
      </div>

      {error ? (
        <div className="notice err" role="alert">
          {error}
        </div>
      ) : null}
      {notice ? <div className="notice info">{notice}</div> : null}

      <div className="row mt14">
        <button className="btn primary" type="submit" disabled={busy}>
          {busy ? 'در حال ذخیره…' : 'ذخیرهٔ تنظیمات'}
        </button>
      </div>
    </form>
  );
}
