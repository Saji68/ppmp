'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { fa } from '@/lib/format';
import { RELATION_LABEL } from '@/lib/format';
import PersonPicker, { type PersonPickerEmployee } from '@/components/admin/people/PersonPicker';
import type { JiraCommitSummary, JiraImportPreview } from '@/lib/importers/jira';

export interface JiraWizardCycle {
  id: string;
  title: string;
  code: string;
  status: string;
}

type Stage = 'upload' | 'preview' | 'done';

async function readJson(res: Response) {
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) throw new Error(data?.error || 'ارتباط با سرور برقرار نشد.');
  return data.data;
}

export default function JiraImportWizard({ cycles }: { cycles: JiraWizardCycle[] }) {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>('upload');
  const [file, setFile] = useState<File | null>(null);
  const [cycleId, setCycleId] = useState(cycles[0]?.id || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [preview, setPreview] = useState<JiraImportPreview | null>(null);
  const [summary, setSummary] = useState<JiraCommitSummary | null>(null);

  /** نگاشت «نام لاتین در Jira → شناسهٔ کارمند» برای نام‌های تطبیق‌نخورده */
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [overrideLabels, setOverrideLabels] = useState<Record<string, string>>({});
  const [previewedOverridesKey, setPreviewedOverridesKey] = useState('{}');

  const overridesKey = JSON.stringify(overrides);
  const overridesDirty = stage === 'preview' && overridesKey !== previewedOverridesKey;

  function setOverride(latin: string, emp: PersonPickerEmployee | null) {
    setOverrides((prev) => {
      const next = { ...prev };
      if (emp) next[latin] = emp.id;
      else delete next[latin];
      return next;
    });
    setOverrideLabels((prev) => {
      const next = { ...prev };
      if (emp) next[latin] = emp.fullName;
      else delete next[latin];
      return next;
    });
  }

  async function runPreview() {
    if (!file) {
      setError('ابتدا فایل HTML خروجی Jira را انتخاب کنید.');
      return;
    }
    if (!cycleId) {
      setError('دورهٔ ارزیابی مقصد را انتخاب کنید.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('cycleId', cycleId);
      fd.append('overrides', overridesKey);
      const res = await fetch('/api/admin/imports/jira?step=preview', { method: 'POST', body: fd });
      const data: JiraImportPreview = await readJson(res);
      setPreview(data);
      setPreviewedOverridesKey(overridesKey);
      setStage('preview');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ارتباط با سرور برقرار نشد.');
    } finally {
      setBusy(false);
    }
  }

  async function runCommit() {
    if (!file || !cycleId) return;
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('cycleId', cycleId);
      fd.append('overrides', overridesKey);
      const res = await fetch('/api/admin/imports/jira?step=commit', { method: 'POST', body: fd });
      const data: JiraCommitSummary = await readJson(res);
      setSummary(data);
      setStage('done');
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ارتباط با سرور برقرار نشد.');
    } finally {
      setBusy(false);
    }
  }

  const STEP_DEF: { key: Stage; label: string }[] = [
    { key: 'upload', label: 'آپلود و انتخاب دوره' },
    { key: 'preview', label: 'پیش‌نمایش و تطبیق نام‌ها' },
    { key: 'done', label: 'تأیید و ورود' },
  ];
  const stageIndex = STEP_DEF.findIndex((s) => s.key === stage);

  return (
    <div className="panel">
      <div className="steps">
        {STEP_DEF.map((s, i) => (
          <div key={s.key} style={{ display: 'contents' }}>
            <div className={`step${i === stageIndex ? ' on' : ''}${i < stageIndex ? ' done' : ''}`}>
              <i>{i < stageIndex ? '✓' : fa(i + 1)}</i>
              <span>{s.label}</span>
            </div>
            {i < STEP_DEF.length - 1 ? <span className="step-line" /> : null}
          </div>
        ))}
      </div>

      {error ? (
        <div className="notice err" role="alert">
          {error}
        </div>
      ) : null}

      {stage === 'upload' ? (
        <div>
          {cycles.length === 0 ? (
            <p className="notice err">
              هیچ دورهٔ ارزیابی‌ای در سامانه ثبت نشده است؛ ابتدا از «دوره‌ها» یک دوره بسازید.
            </p>
          ) : null}
          <div className="field">
            <label htmlFor="jira-cycle">دورهٔ ارزیابی مقصد</label>
            <select
              id="jira-cycle"
              className="select"
              value={cycleId}
              onChange={(e) => setCycleId(e.target.value)}
              disabled={cycles.length === 0}
            >
              {cycles.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} ({c.code})
                </option>
              ))}
            </select>
            <span className="hint">نظرهای این فایل به‌عنوان ارزیابی در همین دوره ثبت می‌شوند.</span>
          </div>
          <div className="field">
            <label htmlFor="jira-file">فایل HTML خروجی‌گرفته‌شده از Jira</label>
            <input
              id="jira-file"
              type="file"
              className="input"
              accept=".html,.htm,text/html"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
            <span className="hint">
              پیش از این کار، افراد و روابط (مدیر مستقیم/ذی‌نفع) باید از «ورود اکسل افراد و روابط» در سامانه
              ثبت شده باشند؛ در غیر این صورت نوع رابطهٔ هر رکورد قابل تشخیص نیست.
            </span>
          </div>
          <div className="row">
            <button type="button" className="btn primary" onClick={runPreview} disabled={busy || !file || !cycleId}>
              {busy ? 'در حال بررسی…' : 'پیش‌نمایش ورود'}
            </button>
          </div>
        </div>
      ) : null}

      {stage === 'preview' && preview ? (
        <div>
          <div className="kpis" style={{ marginBottom: 14 }}>
            <div className="kpi">
              <div className="k">کل رکوردها</div>
              <div className="v">{fa(preview.totalRecords)}</div>
            </div>
            <div className="kpi">
              <div className="k">آمادهٔ ورود</div>
              <div className="v">{fa(preview.ready.length)}</div>
            </div>
            <div className="kpi">
              <div className="k">دارای نمره</div>
              <div className="v">{fa(preview.withScore)}</div>
            </div>
            <div className="kpi">
              <div className="k">بدون نمره</div>
              <div className="v">{fa(preview.withoutScore)}</div>
            </div>
            <div className={`kpi${preview.unmatchedNames.length ? ' alert' : ''}`}>
              <div className="k">نام تطبیق‌نخورده</div>
              <div className="v">{fa(preview.unmatchedNames.length)}</div>
            </div>
            <div className={`kpi${preview.conflicts.length ? ' alert' : ''}`}>
              <div className="k">تعارض</div>
              <div className="v">{fa(preview.conflicts.length)}</div>
            </div>
          </div>

          {preview.warnings.length ? (
            <div className="notice info">
              {preview.warnings.slice(0, 8).map((w, i) => (
                <div key={i}>{w}</div>
              ))}
              {preview.warnings.length > 8 ? <div>و {fa(preview.warnings.length - 8)} هشدار دیگر…</div> : null}
            </div>
          ) : null}

          {overridesDirty ? (
            <div className="notice info">
              نگاشت نام‌ها تغییر کرده است. برای دیدن اثر آن روی نتیجه، پیش‌نمایش را دوباره بسازید.
              <button type="button" className="btn ghost sm" style={{ marginRight: 10 }} onClick={runPreview} disabled={busy}>
                {busy ? 'در حال ساخت…' : 'بازسازی پیش‌نمایش'}
              </button>
            </div>
          ) : null}

          {preview.unmatchedNames.length ? (
            <>
              <h3>نام‌های تطبیق‌نخورده — نگاشت دستی</h3>
              <div className="tablewrap" style={{ marginBottom: 14 }}>
                <table>
                  <thead>
                    <tr>
                      <th>نام لاتین در Jira</th>
                      <th>تعداد رکورد</th>
                      <th>حدس سامانه</th>
                      <th>نگاشت دستی</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.unmatchedNames.map((u) => (
                      <tr key={u.latin}>
                        <td className="nm">{u.latin}</td>
                        <td className="num">{fa(u.occurrences)}</td>
                        <td>
                          {u.candidates.length ? (
                            <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
                              {u.candidates.map((c) => (
                                <button
                                  key={c.id}
                                  type="button"
                                  className="tag t-brand"
                                  style={{ cursor: 'pointer', border: 0 }}
                                  onClick={() => setOverride(u.latin, { id: c.id, fullName: c.name, personnelCode: null, orgUnitName: null })}
                                  title="این گزینه به‌عنوان نگاشت انتخاب شود"
                                >
                                  {c.name}
                                </button>
                              ))}
                            </div>
                          ) : u.guess ? (
                            <span className="muted small">
                              «{u.guess}» (شباهت {fa(Math.round(u.guessScore * 100))}٪) — کمتر از آستانهٔ تطبیق خودکار
                            </span>
                          ) : (
                            <span className="muted small">حدسی یافت نشد</span>
                          )}
                        </td>
                        <td style={{ minWidth: 220 }}>
                          <PersonPicker
                            value={overrides[u.latin] || null}
                            onChange={(_id, emp) => setOverride(u.latin, emp)}
                            placeholder="جست‌وجوی فرد…"
                          />
                          {overrideLabels[u.latin] ? (
                            <span className="tag t-ok" style={{ marginTop: 4 }}>
                              انتخاب‌شده: {overrideLabels[u.latin]}
                            </span>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}

          {preview.conflicts.length ? (
            <>
              <h3>تعارض‌ها — این رکوردها وارد نمی‌شوند</h3>
              <div className="tablewrap" style={{ marginBottom: 14 }}>
                <table>
                  <thead>
                    <tr>
                      <th>کلید</th>
                      <th>ارزیاب</th>
                      <th>فرد ارزیابی‌شونده</th>
                      <th>دلیل</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.conflicts.slice(0, 50).map((c, i) => (
                      <tr key={i}>
                        <td className="nm">{c.key}</td>
                        <td>{c.reporterName || '—'}</td>
                        <td>{c.targetName || '—'}</td>
                        <td className="qt">{c.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {preview.conflicts.length > 50 ? (
                <p className="muted small">و {fa(preview.conflicts.length - 50)} مورد دیگر…</p>
              ) : null}
            </>
          ) : null}

          {preview.ready.length ? (
            <>
              <h3>رکوردهای آماده</h3>
              <div className="tablewrap" style={{ marginBottom: 14 }}>
                <table>
                  <thead>
                    <tr>
                      <th>کلید</th>
                      <th>تاریخ</th>
                      <th>ارزیاب</th>
                      <th>نوع رابطه</th>
                      <th>فرد ارزیابی‌شونده</th>
                      <th>نمره</th>
                      <th>وضعیت</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.ready.slice(0, 50).map((r, i) => (
                      <tr key={i}>
                        <td className="nm">{r.key}</td>
                        <td>{r.dateLabel || '—'}</td>
                        <td>{r.evaluatorName}</td>
                        <td>
                          <span className="tag t-brand">{RELATION_LABEL[r.type] || r.type}</span>
                        </td>
                        <td>{r.targetName}</td>
                        <td className="num">
                          {r.excluded ? <span className="tag t-mute">مستثنا</span> : r.score !== null ? fa(r.score) : '—'}
                        </td>
                        <td>
                          {r.alreadyExists ? (
                            <span className="tag t-lo">پیش‌تر ثبت شده</span>
                          ) : (
                            <span className="tag t-ok">تازه</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {preview.ready.length > 50 ? (
                <p className="muted small">و {fa(preview.ready.length - 50)} مورد دیگر…</p>
              ) : null}
            </>
          ) : null}

          <div className="row mt14">
            <button type="button" className="btn primary" onClick={runCommit} disabled={busy || overridesDirty}>
              {busy ? 'در حال ورود…' : 'تأیید و ورود قطعی'}
            </button>
            <button
              type="button"
              className="btn ghost"
              onClick={() => {
                setStage('upload');
                setPreview(null);
              }}
              disabled={busy}
            >
              بازگشت
            </button>
          </div>
          {overridesDirty ? (
            <p className="hint">پیش از ثبت نهایی، پیش‌نمایش را با نگاشت‌های تازه بازسازی کنید.</p>
          ) : null}
        </div>
      ) : null}

      {stage === 'done' && summary ? (
        <div>
          <div className="notice info">ورود اطلاعات از Jira با موفقیت انجام شد.</div>
          <div className="kpis" style={{ marginBottom: 14 }}>
            <div className="kpi">
              <div className="k">ثبت‌شده</div>
              <div className="v">{fa(summary.committed)}</div>
            </div>
            <div className="kpi">
              <div className="k">تکراری</div>
              <div className="v">{fa(summary.duplicates)}</div>
            </div>
            <div className={`kpi${summary.failed ? ' alert' : ''}`}>
              <div className="k">ناموفق</div>
              <div className="v">{fa(summary.failed)}</div>
            </div>
            <div className={`kpi${summary.conflicts.length ? ' alert' : ''}`}>
              <div className="k">تعارض نادیده‌گرفته‌شده</div>
              <div className="v">{fa(summary.conflicts.length)}</div>
            </div>
          </div>
          <div className="row">
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                setStage('upload');
                setFile(null);
                setPreview(null);
                setSummary(null);
                setOverrides({});
                setOverrideLabels({});
                setPreviewedOverridesKey('{}');
              }}
            >
              ورود فایل دیگر
            </button>
            <button type="button" className="btn ghost" onClick={() => router.push('/admin/imports')}>
              بازگشت به فهرست ورودها
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
