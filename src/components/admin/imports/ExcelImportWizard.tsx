'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { fa } from '@/lib/format';
import type {
  ColumnMapping,
  ExcelColumnRole,
  ExcelCommitSummary,
  ExcelImportPreview,
  ExcelInspectResult,
  MappedColumn,
} from '@/lib/importers/excel';

/* برچسب فارسی نقش هر ستون — عمداً این‌جا هم تعریف شده (نه import از lib سرور)
   تا هیچ کد سمت سرور (exceljs، اتصال دیتابیس) به باندل کلاینت راه پیدا نکند */
const ROLE_OPTIONS: { value: ExcelColumnRole | ''; label: string }[] = [
  { value: '', label: '— نادیده گرفته شود —' },
  { value: 'fullName', label: 'نام' },
  { value: 'personnelCode', label: 'کد پرسنلی' },
  { value: 'orgUnit', label: 'واحد سازمانی' },
  { value: 'position', label: 'سمت' },
  { value: 'manager', label: 'مدیر مستقیم' },
  { value: 'stakeholder', label: 'ذی‌نفع' },
];

type Stage = 'upload' | 'mapping' | 'preview' | 'done';

async function readJson(res: Response) {
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) throw new Error(data?.error || 'ارتباط با سرور برقرار نشد.');
  return data.data;
}

export default function ExcelImportWizard() {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>('upload');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [inspect, setInspect] = useState<ExcelInspectResult | null>(null);
  const [columns, setColumns] = useState<MappedColumn[]>([]);
  const [preview, setPreview] = useState<ExcelImportPreview | null>(null);
  const [summary, setSummary] = useState<ExcelCommitSummary | null>(null);

  function setRole(index: number, role: ExcelColumnRole | '') {
    setColumns((prev) => prev.map((c) => (c.index === index ? { ...c, role: role || null } : c)));
  }

  async function submitInspect() {
    if (!file) {
      setError('ابتدا یک فایل انتخاب کنید.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/admin/imports/excel?step=inspect', { method: 'POST', body: fd });
      const data: ExcelInspectResult = await readJson(res);
      setInspect(data);
      setColumns(data.suggestedMapping.columns);
      setStage('mapping');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ارتباط با سرور برقرار نشد.');
    } finally {
      setBusy(false);
    }
  }

  async function submitPreview() {
    if (!file || !inspect) return;
    if (!columns.some((c) => c.role === 'fullName')) {
      setError('ستون «نام» را مشخص کنید؛ بدون آن نمی‌توان افراد را شناسایی کرد.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const mapping: ColumnMapping = { headerRowIndex: inspect.headerRowIndex, columns };
      const fd = new FormData();
      fd.append('file', file);
      fd.append('mapping', JSON.stringify(mapping));
      const res = await fetch('/api/admin/imports/excel?step=preview', { method: 'POST', body: fd });
      const data: ExcelImportPreview = await readJson(res);
      setPreview(data);
      setStage('preview');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ارتباط با سرور برقرار نشد.');
    } finally {
      setBusy(false);
    }
  }

  async function submitCommit() {
    if (!file || !inspect) return;
    setBusy(true);
    setError(null);
    try {
      const mapping: ColumnMapping = { headerRowIndex: inspect.headerRowIndex, columns };
      const fd = new FormData();
      fd.append('file', file);
      fd.append('mapping', JSON.stringify(mapping));
      const res = await fetch('/api/admin/imports/excel?step=commit', { method: 'POST', body: fd });
      const data: ExcelCommitSummary = await readJson(res);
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
    { key: 'upload', label: 'آپلود فایل' },
    { key: 'mapping', label: 'نگاشت ستون‌ها' },
    { key: 'preview', label: 'پیش‌نمایش' },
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
          <div className="field">
            <label htmlFor="excel-file">فایل اکسل یا CSV افراد و روابط</label>
            <input
              id="excel-file"
              type="file"
              className="input"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
            <span className="hint">
              فایل باید ستونی برای «نام همکار» داشته باشد؛ ستون‌های مدیر مستقیم، ذی‌نفعان، کد پرسنلی، واحد
              سازمانی و سمت اختیاری‌اند و در مرحلهٔ بعد نگاشت می‌شوند.
            </span>
          </div>
          <div className="row">
            <button type="button" className="btn primary" onClick={submitInspect} disabled={busy || !file}>
              {busy ? 'در حال بررسی…' : 'بارگذاری و بررسی فایل'}
            </button>
          </div>
        </div>
      ) : null}

      {stage === 'mapping' && inspect ? (
        <div>
          <p className="sub">
            {fa(inspect.dataRowCount)} سطر داده زیر سربرگ (ردیف {fa(inspect.headerRowIndex + 1)}) پیدا شد. برای هر
            ستون، نقش آن را مشخص کنید.
          </p>
          {inspect.warnings.length ? (
            <div className="notice info">{inspect.warnings.join(' ')}</div>
          ) : null}
          <div className="tablewrap">
            <table>
              <thead>
                <tr>
                  {inspect.headers.map((h, i) => (
                    <th key={i}>{h || `ستون ${fa(i + 1)}`}</th>
                  ))}
                </tr>
                <tr>
                  {inspect.headers.map((_, i) => (
                    <th key={i}>
                      <select
                        className="select"
                        value={columns.find((c) => c.index === i)?.role || ''}
                        onChange={(e) => setRole(i, e.target.value as ExcelColumnRole | '')}
                      >
                        {ROLE_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {inspect.sampleRows.map((row, ri) => (
                  <tr key={ri}>
                    {inspect.headers.map((_, ci) => (
                      <td key={ci}>{row[ci] || '—'}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row mt14">
            <button type="button" className="btn primary" onClick={submitPreview} disabled={busy}>
              {busy ? 'در حال ساخت پیش‌نمایش…' : 'پیش‌نمایش ورود'}
            </button>
            <button type="button" className="btn ghost" onClick={() => setStage('upload')} disabled={busy}>
              بازگشت
            </button>
          </div>
        </div>
      ) : null}

      {stage === 'preview' && preview ? (
        <div>
          <div className="kpis" style={{ marginBottom: 14 }}>
            <div className="kpi">
              <div className="k">کارمند تازه</div>
              <div className="v">{fa(preview.newEmployees.length)}</div>
            </div>
            <div className="kpi">
              <div className="k">به‌روزرسانی کارمند</div>
              <div className="v">{fa(preview.updatedEmployees.length)}</div>
            </div>
            <div className="kpi">
              <div className="k">رابطهٔ تازه</div>
              <div className="v">{fa(preview.newRelationships.length)}</div>
            </div>
            <div className={`kpi${preview.conflicts.length ? ' alert' : ''}`}>
              <div className="k">تعارض</div>
              <div className="v">{fa(preview.conflicts.length)}</div>
            </div>
          </div>

          {preview.warnings.length ? <div className="notice info">{preview.warnings.join(' ')}</div> : null}

          {preview.conflicts.length ? (
            <>
              <h3>تعارض‌ها — این موارد وارد نمی‌شوند</h3>
              <div className="tablewrap" style={{ marginBottom: 14 }}>
                <table>
                  <thead>
                    <tr>
                      <th>سطر</th>
                      <th>نوع</th>
                      <th>نام</th>
                      <th>دلیل</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.conflicts.map((c, i) => (
                      <tr key={i}>
                        <td className="num">{fa(c.row)}</td>
                        <td>{c.field === 'employee' ? 'فرد' : c.field === 'manager' ? 'مدیر مستقیم' : 'ذی‌نفع'}</td>
                        <td className="nm">{c.name}</td>
                        <td className="qt">
                          {c.reason}
                          {c.candidates.length ? ` (گزینه‌های محتمل: ${c.candidates.map((x) => x.name).join('، ')})` : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}

          {preview.newEmployees.length ? (
            <>
              <h3>کارمندان تازه</h3>
              <div className="tablewrap" style={{ marginBottom: 14 }}>
                <table>
                  <thead>
                    <tr>
                      <th>سطر</th>
                      <th>نام</th>
                      <th>کد پرسنلی</th>
                      <th>واحد</th>
                      <th>سمت</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.newEmployees.slice(0, 50).map((e, i) => (
                      <tr key={i}>
                        <td className="num">{fa(e.row)}</td>
                        <td className="nm">{e.fullName}</td>
                        <td className="num">{e.personnelCode ? fa(e.personnelCode) : '—'}</td>
                        <td>{e.orgUnitName || '—'}</td>
                        <td>{e.position || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {preview.newEmployees.length > 50 ? (
                <p className="muted small">و {fa(preview.newEmployees.length - 50)} مورد دیگر…</p>
              ) : null}
            </>
          ) : null}

          {preview.updatedEmployees.length ? (
            <>
              <h3>کارمندان به‌روزرسانی‌شده</h3>
              <div className="tablewrap" style={{ marginBottom: 14 }}>
                <table>
                  <thead>
                    <tr>
                      <th>سطر</th>
                      <th>نام</th>
                      <th>روش تطبیق</th>
                      <th>تغییرات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.updatedEmployees.slice(0, 50).map((u, i) => (
                      <tr key={i}>
                        <td className="num">{fa(u.row)}</td>
                        <td className="nm">{u.fullName}</td>
                        <td>
                          {u.matchedBy === 'personnelCode' ? 'کد پرسنلی' : u.matchedBy === 'normalizedName' ? 'نام' : 'تطبیق فازی'}
                        </td>
                        <td className="qt">
                          {Object.keys(u.changes).length
                            ? Object.entries(u.changes)
                                .map(([k, v]) => `${k}: «${v.from ?? '—'}» ← «${v.to ?? '—'}»`)
                                .join('، ')
                            : 'بدون تغییر (فقط تطبیق)'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {preview.updatedEmployees.length > 50 ? (
                <p className="muted small">و {fa(preview.updatedEmployees.length - 50)} مورد دیگر…</p>
              ) : null}
            </>
          ) : null}

          {preview.newRelationships.length ? (
            <>
              <h3>روابط تازه</h3>
              <div className="tablewrap" style={{ marginBottom: 14 }}>
                <table>
                  <thead>
                    <tr>
                      <th>سطر</th>
                      <th>ارزیاب</th>
                      <th>نوع رابطه</th>
                      <th>فرد</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.newRelationships.slice(0, 50).map((r, i) => (
                      <tr key={i}>
                        <td className="num">{fa(r.row)}</td>
                        <td className="nm">{r.evaluatorName}</td>
                        <td>
                          <span className="tag t-brand">{r.type === 'MANAGER' ? 'مدیر مستقیم' : 'ذی‌نفع'}</span>
                        </td>
                        <td className="nm">{r.targetName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {preview.newRelationships.length > 50 ? (
                <p className="muted small">و {fa(preview.newRelationships.length - 50)} مورد دیگر…</p>
              ) : null}
            </>
          ) : null}

          {!preview.newEmployees.length && !preview.updatedEmployees.length && !preview.newRelationships.length ? (
            <p className="notice plain">
              با این نگاشت، چیزی برای ورود یا به‌روزرسانی پیدا نشد. اگر انتظار نتیجهٔ دیگری داشتید، به نگاشت ستون‌ها
              برگردید.
            </p>
          ) : null}

          <div className="row mt14">
            <button type="button" className="btn primary" onClick={submitCommit} disabled={busy}>
              {busy ? 'در حال ورود…' : 'تأیید و ورود قطعی'}
            </button>
            <button type="button" className="btn ghost" onClick={() => setStage('mapping')} disabled={busy}>
              بازگشت به نگاشت
            </button>
          </div>
        </div>
      ) : null}

      {stage === 'done' && summary ? (
        <div>
          <div className="notice info">ورود اطلاعات با موفقیت انجام شد.</div>
          <div className="kpis" style={{ marginBottom: 14 }}>
            <div className="kpi">
              <div className="k">کارمند تازه</div>
              <div className="v">{fa(summary.createdEmployees)}</div>
            </div>
            <div className="kpi">
              <div className="k">کارمند به‌روزشده</div>
              <div className="v">{fa(summary.changedEmployees)}</div>
            </div>
            <div className="kpi">
              <div className="k">رابطهٔ تازه</div>
              <div className="v">{fa(summary.createdRelationships)}</div>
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
                setInspect(null);
                setColumns([]);
                setPreview(null);
                setSummary(null);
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
