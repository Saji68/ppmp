'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { fa, pct, RELATION_LABEL } from '@/lib/format';

type RelationTypeValue = 'MANAGER' | 'STAKEHOLDER' | 'PEER' | 'SELF' | 'OTHER';
type QuestionTypeValue = 'SCALE' | 'SINGLE_CHOICE' | 'TEXT' | 'NUMBER';

export interface QuestionOptionData {
  id: string;
  order: number;
  label: string;
  percent: number | null;
  level: number | null;
  excluded: boolean;
}

export interface QuestionData {
  id: string;
  appliesTo: RelationTypeValue | null;
  order: number;
  text: string;
  helpText: string | null;
  type: QuestionTypeValue;
  required: boolean;
  isPrimaryScore: boolean;
  minValue: number | null;
  maxValue: number | null;
  options: QuestionOptionData[];
}

const TYPE_LABEL: Record<QuestionTypeValue, string> = {
  SCALE: 'مقیاس (چند گزینه با درصد و سطح)',
  SINGLE_CHOICE: 'تک‌انتخابی',
  TEXT: 'متنی',
  NUMBER: 'عددی',
};

const GROUPS: { key: string; value: RelationTypeValue | null; label: string }[] = [
  { key: 'MANAGER', value: 'MANAGER', label: RELATION_LABEL.MANAGER },
  { key: 'STAKEHOLDER', value: 'STAKEHOLDER', label: RELATION_LABEL.STAKEHOLDER },
  { key: 'PEER', value: 'PEER', label: RELATION_LABEL.PEER },
  { key: 'SELF', value: 'SELF', label: RELATION_LABEL.SELF },
  { key: 'OTHER', value: 'OTHER', label: RELATION_LABEL.OTHER },
  { key: 'ALL', value: null, label: 'سوال‌های مشترک (همهٔ انواع رابطه)' },
];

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

function numOrNull(fd: FormData, name: string): number | null {
  const v = String(fd.get(name) ?? '').trim();
  return v === '' ? null : Number(v);
}
function str(fd: FormData, name: string): string {
  return String(fd.get(name) ?? '');
}

export default function QuestionEditor({ cycleId, questions }: { cycleId: string; questions: QuestionData[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingOptionId, setEditingOptionId] = useState<string | null>(null);
  const [addingGroupKey, setAddingGroupKey] = useState<string | null>(null);

  function fail(e: unknown, fallback: string) {
    setError(e instanceof Error ? e.message : fallback);
  }

  /* --------------------------------------------------------- سوال‌ها ---- */

  async function addQuestion(e: React.FormEvent<HTMLFormElement>, appliesTo: RelationTypeValue | null) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setError(null);
    setBusyId('__add__');
    try {
      await call('/api/admin/questions', 'POST', {
        cycleId,
        appliesTo,
        text: str(fd, 'text'),
        helpText: str(fd, 'helpText') || null,
        type: str(fd, 'type') as QuestionTypeValue,
        required: fd.get('required') === 'on',
        isPrimaryScore: fd.get('isPrimaryScore') === 'on',
        minValue: numOrNull(fd, 'minValue'),
        maxValue: numOrNull(fd, 'maxValue'),
      });
      setAddingGroupKey(null);
      router.refresh();
    } catch (e2) {
      fail(e2, 'افزودن سوال ناموفق بود.');
    } finally {
      setBusyId(null);
    }
  }

  async function saveQuestion(e: React.FormEvent<HTMLFormElement>, q: QuestionData) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const appliesRaw = str(fd, 'appliesTo');
    setError(null);
    setBusyId(q.id);
    try {
      await call(`/api/admin/questions/${q.id}`, 'PATCH', {
        appliesTo: appliesRaw === 'ALL' ? null : (appliesRaw as RelationTypeValue),
        text: str(fd, 'text'),
        helpText: str(fd, 'helpText') || null,
        type: str(fd, 'type') as QuestionTypeValue,
        required: fd.get('required') === 'on',
        isPrimaryScore: fd.get('isPrimaryScore') === 'on',
        minValue: numOrNull(fd, 'minValue'),
        maxValue: numOrNull(fd, 'maxValue'),
      });
      setEditingId(null);
      router.refresh();
    } catch (e2) {
      fail(e2, 'ذخیرهٔ سوال ناموفق بود.');
    } finally {
      setBusyId(null);
    }
  }

  async function deleteQuestion(q: QuestionData) {
    if (!confirm(`سوال «${q.text}» و همهٔ گزینه‌های آن حذف شود؟`)) return;
    setError(null);
    setBusyId(q.id);
    try {
      await call(`/api/admin/questions/${q.id}`, 'DELETE');
      if (editingId === q.id) setEditingId(null);
      router.refresh();
    } catch (e2) {
      fail(e2, 'حذف سوال ناموفق بود.');
    } finally {
      setBusyId(null);
    }
  }

  async function moveQuestion(list: QuestionData[], idx: number, dir: -1 | 1) {
    const j = idx + dir;
    if (j < 0 || j >= list.length) return;
    const a = list[idx];
    const b = list[j];
    setError(null);
    setBusyId(a.id);
    try {
      await call(`/api/admin/questions/${a.id}`, 'PATCH', { order: b.order });
      await call(`/api/admin/questions/${b.id}`, 'PATCH', { order: a.order });
      router.refresh();
    } catch (e2) {
      fail(e2, 'جابه‌جایی سوال ناموفق بود.');
    } finally {
      setBusyId(null);
    }
  }

  /* ---------------------------------------------------------- گزینه‌ها -- */

  async function addOption(e: React.FormEvent<HTMLFormElement>, questionId: string) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setError(null);
    setBusyId(`__addopt_${questionId}`);
    try {
      await call('/api/admin/question-options', 'POST', {
        questionId,
        label: str(fd, 'label'),
        percent: numOrNull(fd, 'percent'),
        level: numOrNull(fd, 'level'),
      });
      e.currentTarget.reset();
      router.refresh();
    } catch (e2) {
      fail(e2, 'افزودن گزینه ناموفق بود.');
    } finally {
      setBusyId(null);
    }
  }

  async function saveOption(e: React.FormEvent<HTMLFormElement>, optionId: string) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setError(null);
    setBusyId(optionId);
    try {
      await call(`/api/admin/question-options/${optionId}`, 'PATCH', {
        label: str(fd, 'label'),
        percent: numOrNull(fd, 'percent'),
        level: numOrNull(fd, 'level'),
        excluded: fd.get('excluded') === 'on',
      });
      setEditingOptionId(null);
      router.refresh();
    } catch (e2) {
      fail(e2, 'ذخیرهٔ گزینه ناموفق بود.');
    } finally {
      setBusyId(null);
    }
  }

  async function deleteOption(opt: QuestionOptionData) {
    if (!confirm(`گزینهٔ «${opt.label}» حذف شود؟`)) return;
    setError(null);
    setBusyId(opt.id);
    try {
      await call(`/api/admin/question-options/${opt.id}`, 'DELETE');
      router.refresh();
    } catch (e2) {
      fail(e2, 'حذف گزینه ناموفق بود.');
    } finally {
      setBusyId(null);
    }
  }

  async function moveOption(list: QuestionOptionData[], idx: number, dir: -1 | 1) {
    const j = idx + dir;
    if (j < 0 || j >= list.length) return;
    const a = list[idx];
    const b = list[j];
    setError(null);
    setBusyId(a.id);
    try {
      await call(`/api/admin/question-options/${a.id}`, 'PATCH', { order: b.order });
      await call(`/api/admin/question-options/${b.id}`, 'PATCH', { order: a.order });
      router.refresh();
    } catch (e2) {
      fail(e2, 'جابه‌جایی گزینه ناموفق بود.');
    } finally {
      setBusyId(null);
    }
  }

  /* ------------------------------------------------------------ نمایش -- */

  const groups = GROUPS.map((g) => ({
    ...g,
    items: questions.filter((q) => q.appliesTo === g.value).slice().sort((a, b) => a.order - b.order),
  }));

  return (
    <div>
      {error ? (
        <div className="notice err" role="alert" style={{ marginBottom: 14 }}>
          {error}
        </div>
      ) : null}

      {groups.map((g) => (
        <div className="panel" key={g.key} style={{ marginBottom: 14 }}>
          <div className="row">
            <h3 style={{ margin: 0 }}>{g.label}</h3>
            <span className="muted small">{fa(g.items.length)} سوال</span>
            <span className="spacer" />
            <button
              className="btn sm"
              type="button"
              onClick={() => setAddingGroupKey(addingGroupKey === g.key ? null : g.key)}
            >
              {addingGroupKey === g.key ? 'بستن فرم افزودن' : '+ افزودن سوال'}
            </button>
          </div>

          {g.items.length === 0 && addingGroupKey !== g.key ? (
            <p className="empty">هنوز سوالی برای این نوع رابطه تعریف نشده است.</p>
          ) : null}

          {g.items.map((q, idx) => {
            const isEditing = editingId === q.id;
            const showOptions = q.type === 'SCALE' || q.type === 'SINGLE_CHOICE';
            return (
              <div key={q.id} className="qcard">
                <div className="row">
                  <span className="tag t-brand">{TYPE_LABEL[q.type]}</span>
                  {q.required ? <span className="tag t-mute">اجباری</span> : null}
                  {q.isPrimaryScore ? <span className="tag t-hi">مبنای نمره</span> : null}
                  <span className="spacer" />
                  <button className="btn sm ghost" type="button" disabled={busyId === q.id || idx === 0} onClick={() => moveQuestion(g.items, idx, -1)}>
                    ↑
                  </button>
                  <button
                    className="btn sm ghost"
                    type="button"
                    disabled={busyId === q.id || idx === g.items.length - 1}
                    onClick={() => moveQuestion(g.items, idx, 1)}
                  >
                    ↓
                  </button>
                  <button className="btn sm" type="button" onClick={() => setEditingId(isEditing ? null : q.id)}>
                    {isEditing ? 'بستن ویرایش' : 'ویرایش'}
                  </button>
                  <button className="btn sm danger" type="button" disabled={busyId === q.id} onClick={() => deleteQuestion(q)}>
                    حذف
                  </button>
                </div>

                {!isEditing ? (
                  <>
                    <p className="qt-title mt8">{q.text}</p>
                    {q.helpText ? <p className="qt-help">{q.helpText}</p> : null}
                  </>
                ) : (
                  <form className="mt8" onSubmit={(e) => saveQuestion(e, q)}>
                    <div className="field">
                      <label>متن سوال</label>
                      <textarea name="text" className="textarea" defaultValue={q.text} required maxLength={500} />
                    </div>
                    <div className="field">
                      <label>راهنمای سوال (اختیاری)</label>
                      <input name="helpText" className="input" defaultValue={q.helpText ?? ''} maxLength={500} />
                    </div>
                    <div className="grid3">
                      <div className="field">
                        <label>نوع رابطه</label>
                        <select name="appliesTo" className="select" defaultValue={q.appliesTo ?? 'ALL'}>
                          {GROUPS.map((gr) => (
                            <option key={gr.key} value={gr.key}>
                              {gr.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="field">
                        <label>نوع سوال</label>
                        <select name="type" className="select" defaultValue={q.type}>
                          {Object.entries(TYPE_LABEL).map(([v, l]) => (
                            <option key={v} value={v}>
                              {l}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="field">
                        <label>حداقل / حداکثر عدد (فقط نوع عددی)</label>
                        <div className="row">
                          <input name="minValue" className="input" defaultValue={q.minValue ?? ''} placeholder="حداقل" inputMode="decimal" />
                          <input name="maxValue" className="input" defaultValue={q.maxValue ?? ''} placeholder="حداکثر" inputMode="decimal" />
                        </div>
                      </div>
                    </div>
                    <div className="row">
                      <label className="row" style={{ gap: 6 }}>
                        <input type="checkbox" name="required" defaultChecked={q.required} /> پاسخ اجباری باشد
                      </label>
                      <label className="row" style={{ gap: 6 }}>
                        <input type="checkbox" name="isPrimaryScore" defaultChecked={q.isPrimaryScore} /> سوالِ مبنای
                        نمره برای این نوع رابطه
                      </label>
                    </div>
                    <div className="row mt8">
                      <button className="btn primary sm" type="submit" disabled={busyId === q.id}>
                        {busyId === q.id ? 'در حال ذخیره…' : 'ذخیرهٔ سوال'}
                      </button>
                      <button className="btn ghost sm" type="button" onClick={() => setEditingId(null)}>
                        انصراف
                      </button>
                    </div>
                  </form>
                )}

                {showOptions ? (
                  <div className="mt8" style={{ borderInlineStart: '2px solid var(--line)', paddingInlineStart: 12 }}>
                    {q.options
                      .slice()
                      .sort((a, b) => a.order - b.order)
                      .map((opt, oidx, arr) =>
                        editingOptionId === opt.id ? (
                          <form
                            key={opt.id}
                            className="row"
                            style={{ padding: '6px 0', flexWrap: 'wrap' }}
                            onSubmit={(e) => saveOption(e, opt.id)}
                          >
                            <input name="label" className="input" defaultValue={opt.label} required style={{ maxWidth: 260 }} />
                            <input name="percent" className="input" defaultValue={opt.percent ?? ''} placeholder="درصد" inputMode="decimal" style={{ maxWidth: 90 }} />
                            <input name="level" className="input" defaultValue={opt.level ?? ''} placeholder="سطح" inputMode="numeric" style={{ maxWidth: 70 }} />
                            <label className="row" style={{ gap: 4 }}>
                              <input type="checkbox" name="excluded" defaultChecked={opt.excluded} /> خارج از محاسبه
                            </label>
                            <button className="btn sm primary" type="submit" disabled={busyId === opt.id}>
                              ذخیره
                            </button>
                            <button className="btn sm ghost" type="button" onClick={() => setEditingOptionId(null)}>
                              انصراف
                            </button>
                          </form>
                        ) : (
                          <div key={opt.id} className="row" style={{ padding: '6px 0', borderTop: oidx ? '1px solid var(--line)' : undefined }}>
                            <span>{opt.label}</span>
                            {opt.level !== null ? <span className="muted small">سطح {fa(opt.level)}</span> : null}
                            {opt.percent !== null ? <span className="tag t-brand">{pct(opt.percent)}</span> : null}
                            {opt.excluded ? <span className="tag t-mute">خارج از محاسبه</span> : null}
                            <span className="spacer" />
                            <button className="btn sm ghost" type="button" disabled={busyId === opt.id || oidx === 0} onClick={() => moveOption(arr, oidx, -1)}>
                              ↑
                            </button>
                            <button
                              className="btn sm ghost"
                              type="button"
                              disabled={busyId === opt.id || oidx === arr.length - 1}
                              onClick={() => moveOption(arr, oidx, 1)}
                            >
                              ↓
                            </button>
                            <button className="btn sm" type="button" onClick={() => setEditingOptionId(opt.id)}>
                              ویرایش
                            </button>
                            <button className="btn sm danger" type="button" disabled={busyId === opt.id} onClick={() => deleteOption(opt)}>
                              حذف
                            </button>
                          </div>
                        ),
                      )}
                    {q.options.length === 0 ? <p className="hint">هنوز گزینه‌ای برای این سوال ثبت نشده است.</p> : null}

                    <form className="row mt8" onSubmit={(e) => addOption(e, q.id)}>
                      <input name="label" className="input" placeholder="متن گزینهٔ تازه" required style={{ flex: 1, minWidth: 160 }} />
                      <input name="percent" className="input" placeholder="درصد" inputMode="decimal" style={{ maxWidth: 90 }} />
                      <input name="level" className="input" placeholder="سطح" inputMode="numeric" style={{ maxWidth: 70 }} />
                      <button className="btn sm" type="submit" disabled={busyId === `__addopt_${q.id}`}>
                        افزودن گزینه
                      </button>
                    </form>
                  </div>
                ) : null}
              </div>
            );
          })}

          {addingGroupKey === g.key ? (
            <form className="qcard" onSubmit={(e) => addQuestion(e, g.value)}>
              <div className="field">
                <label>متن سوال</label>
                <textarea name="text" className="textarea" required maxLength={500} />
              </div>
              <div className="field">
                <label>راهنمای سوال (اختیاری)</label>
                <input name="helpText" className="input" maxLength={500} />
              </div>
              <div className="grid3">
                <div className="field">
                  <label>نوع سوال</label>
                  <select name="type" className="select" defaultValue="SCALE">
                    {Object.entries(TYPE_LABEL).map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>حداقل / حداکثر عدد (فقط نوع عددی)</label>
                  <div className="row">
                    <input name="minValue" className="input" placeholder="حداقل" inputMode="decimal" />
                    <input name="maxValue" className="input" placeholder="حداکثر" inputMode="decimal" />
                  </div>
                </div>
              </div>
              <div className="row">
                <label className="row" style={{ gap: 6 }}>
                  <input type="checkbox" name="required" defaultChecked /> پاسخ اجباری باشد
                </label>
                <label className="row" style={{ gap: 6 }}>
                  <input type="checkbox" name="isPrimaryScore" /> سوالِ مبنای نمره برای این نوع رابطه
                </label>
              </div>
              <div className="row mt8">
                <button className="btn primary sm" type="submit" disabled={busyId === '__add__'}>
                  {busyId === '__add__' ? 'در حال افزودن…' : 'افزودن سوال'}
                </button>
                <button className="btn ghost sm" type="button" onClick={() => setAddingGroupKey(null)}>
                  انصراف
                </button>
              </div>
            </form>
          ) : null}
        </div>
      ))}
    </div>
  );
}
