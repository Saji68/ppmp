'use client';

import { useCallback, useMemo, useState } from 'react';
import { RELATION_LABEL, fa } from '@/lib/format';

/* ------------------------------------------------------------- انواع ---- */

interface Person {
  id: string;
  name: string;
  position: string | null;
  orgUnit: string | null;
}

interface TargetItem {
  assignmentId: string;
  target: Person;
  type: string;
  status: 'PENDING' | 'COMPLETED' | 'EXEMPT';
  completedAt: string | Date | null;
}

interface Option {
  id: string;
  label: string;
  level: number | null;
}

interface Question {
  id: string;
  text: string;
  helpText: string | null;
  type: 'SCALE' | 'SINGLE_CHOICE' | 'TEXT' | 'NUMBER';
  required: boolean;
  options: Option[];
}

interface FormData {
  assignmentId: string;
  type: string;
  alreadySubmitted: boolean;
  allowResubmit: boolean;
  questions: Question[];
}

type Step = 'who' | 'whom' | 'form' | 'done';

/* ------------------------------------------------------------ کمکی‌ها --- */

const norm = (s: string) =>
  s.replace(/[‌‎‏]/g, ' ').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/\s+/g, ' ').trim();

function Steps({ current }: { current: Step }) {
  const order: Step[] = ['who', 'whom', 'form', 'done'];
  const labels: Record<Step, string> = {
    who: 'نام شما',
    whom: 'انتخاب همکار',
    form: 'ثبت نظر',
    done: 'پایان',
  };
  const idx = order.indexOf(current);
  return (
    <div className="steps" aria-hidden="true">
      {order.map((s, i) => (
        <span key={s} style={{ display: 'contents' }}>
          <span className={'step' + (i === idx ? ' on' : i < idx ? ' done' : '')}>
            <i>{i < idx ? '✓' : fa(i + 1)}</i>
            {labels[s]}
          </span>
          {i < order.length - 1 ? <span className="step-line" /> : null}
        </span>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------- فرم ------ */

export default function EvaluateFlow({
  token,
  kind,
  cycle,
  evaluator: initialEvaluator,
  evaluators,
  initialTargets,
  finishMessage,
}: {
  token: string;
  kind: 'PUBLIC' | 'PERSONAL' | 'ASSIGNMENT';
  cycle: { title: string; description: string | null; anonymous: boolean; deadline: string | null };
  evaluator: Person | null;
  evaluators: Person[] | null;
  initialTargets: TargetItem[] | null;
  /** متن پایان فرم از «تنظیمات» پنل؛ اگر خالی باشد متن پیش‌فرض نمایش داده می‌شود */
  finishMessage?: string | null;
}) {
  const [evaluator, setEvaluator] = useState<Person | null>(initialEvaluator);
  const [targets, setTargets] = useState<TargetItem[] | null>(initialTargets);
  const [target, setTarget] = useState<Person | null>(null);
  const [form, setForm] = useState<FormData | null>(null);
  const [answers, setAnswers] = useState<Record<string, { optionId?: string; valueText?: string }>>({});
  const [step, setStep] = useState<Step>(kind === 'PUBLIC' ? 'who' : 'whom');
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const api = `/api/public/evaluate/${encodeURIComponent(token)}`;

  const call = useCallback(async (url: string, init?: RequestInit) => {
    const res = await fetch(url, init);
    let data: { ok?: boolean; data?: unknown; error?: string } = {};
    try {
      data = await res.json();
    } catch {
      throw new Error('پاسخ سرور قابل خواندن نبود.');
    }
    if (!res.ok || !data.ok) throw new Error(data.error || 'درخواست انجام نشد.');
    return data.data;
  }, []);

  /* --- مرحلهٔ ۱: انتخاب ارزیاب --- */
  const filteredEvaluators = useMemo(() => {
    if (!evaluators) return [];
    const q = norm(query);
    if (!q) return evaluators;
    return evaluators.filter((e) => norm(e.name).includes(q) || norm(e.orgUnit || '').includes(q));
  }, [evaluators, query]);

  async function pickEvaluator(p: Person) {
    setBusy(true);
    setError(null);
    try {
      const data = (await call(`${api}/targets?evaluatorId=${p.id}`)) as { targets: TargetItem[] };
      setEvaluator(p);
      setTargets(data.targets);
      setQuery('');
      setStep('whom');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  /* --- مرحلهٔ ۲: انتخاب فرد مورد ارزیابی --- */
  async function pickTarget(item: TargetItem) {
    if (!evaluator) return;
    setBusy(true);
    setError(null);
    try {
      const data = (await call(
        `${api}/form?evaluatorId=${evaluator.id}&targetId=${item.target.id}`,
      )) as FormData;
      setTarget(item.target);
      setForm(data);
      setAnswers({});
      setStep('form');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  /* --- مرحلهٔ ۳: ثبت --- */
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!evaluator || !target || !form) return;

    const missing = form.questions.find((q) => {
      if (!q.required) return false;
      const a = answers[q.id];
      if (q.type === 'TEXT') return !a?.valueText?.trim();
      return !a?.optionId;
    });
    if (missing) {
      setError(`لطفاً به سوال «${missing.text}» پاسخ دهید.`);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await call(`${api}/submit`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          evaluatorId: evaluator.id,
          targetId: target.id,
          answers: form.questions
            .map((q) => {
              const a = answers[q.id];
              if (!a) return null;
              if (q.type === 'TEXT') {
                return a.valueText?.trim() ? { questionId: q.id, valueText: a.valueText.trim() } : null;
              }
              return a.optionId ? { questionId: q.id, optionId: a.optionId } : null;
            })
            .filter(Boolean),
        }),
      });

      setTargets((prev) =>
        (prev || []).map((t) =>
          t.target.id === target.id ? { ...t, status: 'COMPLETED', completedAt: new Date() } : t,
        ),
      );
      setStep('done');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const remaining = (targets || []).filter((t) => t.status === 'PENDING');

  /* ------------------------------------------------------------ نمایش -- */

  return (
    <div className="pub-card">
      <Steps current={step} />

      {error ? (
        <div className="notice err" role="alert" style={{ marginTop: 0, marginBottom: 14 }}>
          {error}
        </div>
      ) : null}

      {/* ---------- مرحلهٔ ۱ ---------- */}
      {step === 'who' ? (
        <>
          <h2 className="display">شما چه کسی هستید؟</h2>
          <p className="lead">
            نام خودتان را از فهرست زیر انتخاب کنید تا همکارانی که باید دربارهٔ آن‌ها نظر بدهید نمایش
            داده شوند.
          </p>
          <div className="field">
            <label htmlFor="q">نام شما</label>
            <input
              id="q"
              className="input"
              placeholder="بخشی از نام خود را بنویسید…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
            />
          </div>
          <div style={{ maxHeight: 360, overflowY: 'auto' }}>
            {filteredEvaluators.length === 0 ? (
              <p className="muted small">همکاری با این نام در فهرست ارزیاب‌های این دوره پیدا نشد.</p>
            ) : (
              filteredEvaluators.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="pickrow"
                  style={{ width: '100%', textAlign: 'start' }}
                  disabled={busy}
                  onClick={() => pickEvaluator(p)}
                >
                  <span>
                    <span className="nm">{p.name}</span>
                    <span className="meta">
                      {[p.position, p.orgUnit].filter(Boolean).join(' — ') || 'بدون واحد ثبت‌شده'}
                    </span>
                  </span>
                </button>
              ))
            )}
          </div>
        </>
      ) : null}

      {/* ---------- مرحلهٔ ۲ ---------- */}
      {step === 'whom' ? (
        <>
          <h2 className="display">
            {evaluator ? `${evaluator.name} عزیز، خوش آمدید` : 'در مورد چه کسی نظر می‌دهید؟'}
          </h2>
          <p className="lead">
            در دورهٔ «{cycle.title}» لازم است دربارهٔ همکاران زیر نظر بدهید. برای شروع، روی نام هر
            کدام بزنید.
            {cycle.deadline ? ` مهلت ثبت: ${cycle.deadline}.` : ''}
          </p>

          {(targets || []).length === 0 ? (
            <div className="notice plain" style={{ marginTop: 0 }}>
              در این دوره ارزیابی‌ای برای شما تعیین نشده است. اگر فکر می‌کنید اشتباهی رخ داده، با مدیر
              سامانه تماس بگیرید.
            </div>
          ) : (
            (targets || []).map((t) => {
              const done = t.status === 'COMPLETED';
              return (
                <button
                  key={t.assignmentId}
                  type="button"
                  className={'pickrow' + (done ? ' done' : '')}
                  style={{ width: '100%', textAlign: 'start' }}
                  disabled={busy || (done && !form?.allowResubmit)}
                  onClick={() => pickTarget(t)}
                >
                  <span>
                    <span className="nm">{t.target.name}</span>
                    <span className="meta">
                      نقش شما: {RELATION_LABEL[t.type] || t.type}
                      {t.target.orgUnit ? ` — ${t.target.orgUnit}` : ''}
                    </span>
                  </span>
                  <span className="st">
                    {done ? (
                      <span className="tag t-ok">ثبت شده</span>
                    ) : (
                      <span className="tag t-mute">ثبت نشده</span>
                    )}
                  </span>
                </button>
              );
            })
          )}

          {kind === 'PUBLIC' ? (
            <button
              type="button"
              className="btn ghost mt14"
              onClick={() => {
                setEvaluator(null);
                setTargets(null);
                setStep('who');
              }}
            >
              ← من شخص دیگری هستم
            </button>
          ) : null}
        </>
      ) : null}

      {/* ---------- مرحلهٔ ۳ ---------- */}
      {step === 'form' && form && target ? (
        <form onSubmit={submit}>
          <h2 className="display">نظر شما دربارهٔ {target.name}</h2>
          <p className="lead">
            نقش شما در این ارزیابی: <b>{RELATION_LABEL[form.type] || form.type}</b>.{' '}
            {cycle.anonymous
              ? 'نام شما در گزارش‌ها نمایش داده نمی‌شود؛ فقط نوع رابطه دیده می‌شود.'
              : 'نظر شما همراه نام شما در گزارش مدیریتی دیده می‌شود.'}
          </p>

          {form.alreadySubmitted ? (
            <div className="notice" style={{ marginTop: 0, marginBottom: 14 }}>
              شما قبلاً دربارهٔ این همکار نظر ثبت کرده‌اید.
              {form.allowResubmit
                ? ' چون این دوره اجازهٔ ویرایش دارد، ثبت تازه جایگزین نظر قبلی می‌شود.'
                : ' امکان ثبت دوباره وجود ندارد.'}
            </div>
          ) : null}

          {form.questions.map((q) => (
            <div className="qcard" key={q.id}>
              <div className="qt-title">
                {q.text} {q.required ? <span className="req">*</span> : null}
              </div>
              {q.helpText ? <div className="qt-help">{q.helpText}</div> : null}

              {q.type === 'TEXT' ? (
                <textarea
                  className="textarea"
                  value={answers[q.id]?.valueText ?? ''}
                  maxLength={4000}
                  placeholder="پاسخ شما…"
                  onChange={(e) =>
                    setAnswers((a) => ({ ...a, [q.id]: { ...a[q.id], valueText: e.target.value } }))
                  }
                />
              ) : (
                <div className="opts">
                  {q.options.map((o) => {
                    const sel = answers[q.id]?.optionId === o.id;
                    return (
                      <label key={o.id} className={'opt' + (sel ? ' sel' : '')}>
                        <input
                          type="radio"
                          name={q.id}
                          value={o.id}
                          checked={sel}
                          onChange={() =>
                            setAnswers((a) => ({ ...a, [q.id]: { ...a[q.id], optionId: o.id } }))
                          }
                        />
                        <span>{o.label}</span>
                        {o.level !== null ? <span className="lv">گزینهٔ {fa(o.level)}</span> : null}
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          ))}

          <div className="row mt14">
            <button className="btn primary" type="submit" disabled={busy}>
              {busy ? 'در حال ثبت…' : 'ثبت نهایی نظر'}
            </button>
            {kind !== 'ASSIGNMENT' ? (
              <button
                type="button"
                className="btn ghost"
                disabled={busy}
                onClick={() => {
                  setForm(null);
                  setTarget(null);
                  setError(null);
                  setStep('whom');
                }}
              >
                بازگشت
              </button>
            ) : null}
          </div>
        </form>
      ) : null}

      {/* ---------- مرحلهٔ ۴ ---------- */}
      {step === 'done' ? (
        <div style={{ textAlign: 'center' }}>
          <div className="done-mark" aria-hidden="true">
            ✓
          </div>
          <h2 className="display">نظر شما با موفقیت ثبت شد.</h2>
          <p className="lead" style={{ whiteSpace: 'pre-line' }}>
            {finishMessage ||
              'از وقتی که گذاشتید سپاسگزاریم. پاسخ شما فقط در اختیار مدیر سامانه قرار می‌گیرد.'}
          </p>

          {remaining.length ? (
            <>
              <div className="notice plain" style={{ justifyContent: 'center' }}>
                {fa(remaining.length)} همکار دیگر باقی مانده است.
              </div>
              <button
                type="button"
                className="btn primary mt14"
                onClick={() => {
                  setForm(null);
                  setTarget(null);
                  setError(null);
                  setStep('whom');
                }}
              >
                ادامه با همکار بعدی
              </button>
            </>
          ) : (
            <p className="muted small mt14">
              همهٔ ارزیابی‌های شما در این دوره تکمیل شده است. می‌توانید این صفحه را ببندید.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
