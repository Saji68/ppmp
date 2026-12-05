'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { DECISION_LABEL, dotClass, fa, num, pct } from '@/lib/format';
import type { DecisionStatusValue } from '@/db/schema';

export interface DrawerCell {
  role: string;
  /** نام ارزیاب یا (در حالت ناشناس) عنوان نوع رابطه — از قبل روی سرور تعیین شده */
  displayName: string;
  state: 'none' | 'missing' | 'done';
  score: number | null;
  level: number | null;
  levelMax: number | null;
  comment: string;
  leanLabel: string | null;
  leanClass: string | null;
  conflict: boolean;
}

export interface DrawerExtra {
  reviewer: string;
  score: number | null;
  text: string;
}

export interface DrawerPersonData {
  id: string;
  name: string;
  tags: string[];
  why: string;
  final: number | null;
  approved: number | null;
  decisionStatus: DecisionStatusValue | null;
  mgrScore: number | null;
  stkMean: number | null;
  avg: number | null;
  range: number | null;
  wMgrUsed: number;
  wStkUsed: number;
  done: number;
  assigned: number;
  self: { score: number | null; comment: string } | null;
  gapSelf: number | null;
  cells: DrawerCell[];
  extras: DrawerExtra[];
}

const TAG_CLASS: Record<string, string> = {
  'نمرهٔ بالای مشکوک': 't-hi',
  'نمرهٔ پایین مشکوک': 't-lo',
  'اختلاف نظر': 't-diff',
  'تناقض متن و نمره': 't-conf',
  طبیعی: 't-ok',
  'داده ناکافی': 't-mute',
  'بدون نظر': 't-mute',
};

function computeText(p: DrawerPersonData): string {
  if (p.final === null) return '—';
  if (p.wMgrUsed && p.wStkUsed) return `${pct(p.mgrScore)} × ${fa(p.wMgrUsed)} + ${pct(p.stkMean)} × ${fa(p.wStkUsed)}`;
  return p.wMgrUsed ? 'فقط نمرهٔ مدیر (وزن ۱)' : 'فقط میانگین ذی‌نفعان (وزن ۱)';
}

function cellDot(c: DrawerCell) {
  if (c.state === 'missing') return <span className="dot miss" />;
  if (c.score === null) return <span className="dot none">—</span>;
  const hasLevel = c.level !== null && c.level !== undefined;
  return <span className={`dot ${dotClass(c.score)}`}>{hasLevel ? fa(c.level as number) : '٪'}</span>;
}

function cellAnswer(c: DrawerCell) {
  if (c.state !== 'done') return 'نظر ثبت نشده';
  const hasLevel = c.level !== null && c.level !== undefined;
  return hasLevel ? `گزینهٔ ${fa(c.level as number)} از ${fa(c.levelMax as number)} — ${pct(c.score)}` : pct(c.score);
}

/**
 * کشوی جزئیات یک همکار (به‌صورت مُدال). به‌جای بازآفرینی جدول‌های سرور،
 * دور محتوای هرکدام از تب‌های تحلیل/نظرها/توضیحات را می‌گیرد و با کلیک روی
 * ردیفی که ویژگی data-person-id دارد (رویداد را از فرزندان دریافت می‌کند)،
 * جزئیات همان فرد را از روی نقشهٔ people پیدا و نمایش می‌دهد.
 */
export default function PersonDrawer({
  people,
  children,
}: {
  people: DrawerPersonData[];
  children: React.ReactNode;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const person = openId ? (byId.get(openId) ?? null) : null;

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (person && !el.open) el.showModal();
    else if (!person && el.open) el.close();
  }, [person]);

  function handleClick(e: React.MouseEvent<HTMLDivElement>) {
    const target = e.target as HTMLElement;
    if (target.closest('select, input, button, a, .dec')) return;
    const row = target.closest<HTMLElement>('[data-person-id]');
    if (row?.dataset.personId) setOpenId(row.dataset.personId);
  }

  return (
    <>
      <div onClick={handleClick}>{children}</div>

      <dialog className="modal" ref={dialogRef} onClose={() => setOpenId(null)} aria-label="جزئیات همکار">
        {person ? (
          <>
            <div className="hd">
              <div style={{ flex: 1, minWidth: 0 }}>
                <h2 className="display" style={{ fontSize: 20 }}>
                  {person.name}
                </h2>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                  {person.tags.map((t) => (
                    <span key={t} className={`tag ${TAG_CLASS[t] || 't-mute'}`}>
                      {t}
                    </span>
                  ))}
                </div>
              </div>
              <button className="btn ghost sm" type="button" onClick={() => setOpenId(null)} aria-label="بستن">
                ✕
              </button>
            </div>

            <div className="bd">
              <div className="mb14">
                <h4 className="small muted mb8">جمع‌بندی</h4>
                <div className="cmtbox">{person.why}</div>
              </div>

              <div className="mb14">
                <h4 className="small muted mb8">شاخص‌ها</h4>
                <dl className="an-kv">
                  <dt>تعداد نظر</dt>
                  <dd>
                    {fa(person.done)} از {fa(person.assigned)} ارزیاب
                  </dd>
                  <dt>نمرهٔ نهایی (وزنی)</dt>
                  <dd>{pct(person.final)}</dd>
                  <dt>نحوهٔ محاسبه</dt>
                  <dd>{computeText(person)}</dd>
                  <dt>وضعیت نمرهٔ نهایی</dt>
                  <dd>{person.decisionStatus ? DECISION_LABEL[person.decisionStatus] : DECISION_LABEL.NONE}</dd>
                  <dt>نمرهٔ نهایی تأییدشده</dt>
                  <dd>{pct(person.approved)}</dd>
                  <dt>نمرهٔ مدیر</dt>
                  <dd>{pct(person.mgrScore)}</dd>
                  <dt>میانگین ذی‌نفعان</dt>
                  <dd>{pct(person.stkMean)}</dd>
                  <dt>میانگین سادهٔ نمره‌ها</dt>
                  <dd>{pct(person.avg)}</dd>
                  <dt>دامنه</dt>
                  <dd>{person.range === null ? '—' : `${num(person.range, 0)} واحد درصد`}</dd>
                  <dt>خودارزیابی</dt>
                  <dd>{person.self ? `${pct(person.self.score)} — ${person.self.comment || 'بدون توضیح'}` : 'ثبت نشده'}</dd>
                  <dt>فاصلهٔ خودارزیابی با نمرهٔ نهایی</dt>
                  <dd>
                    {person.gapSelf === null
                      ? '—'
                      : `${person.gapSelf > 0 ? '+' : '−'}${num(Math.abs(person.gapSelf), 0)} واحد درصد`}
                  </dd>
                </dl>
              </div>

              <div>
                <h4 className="small muted mb8">نظرها</h4>
                {person.cells
                  .filter((c) => c.state !== 'none')
                  .map((c, i) => (
                    <div key={i} className={`an-qrow${c.state === 'missing' ? ' missing' : ''}`}>
                      {cellDot(c)}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="who">
                          {c.displayName}
                          {c.leanLabel ? (
                            <span className={`lean ${c.leanClass}${c.conflict ? ' conf' : ''}`}>
                              {c.leanLabel}
                              {c.conflict ? ' ⚠' : ''}
                            </span>
                          ) : null}
                        </div>
                        <div className="role">{c.role}</div>
                        <div className="ans">{cellAnswer(c)}</div>
                        {c.comment ? <div className="cmtbox mt8">{c.comment}</div> : null}
                      </div>
                    </div>
                  ))}
                {person.extras.map((ex, i) => (
                  <div key={`extra-${i}`} className="an-qrow">
                    <span className={`dot ${ex.score === null ? 'none' : dotClass(ex.score)}`}>
                      {ex.score === null ? '—' : pct(ex.score)}
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="who">{ex.reviewer}</div>
                      <div className="role">خارج از فهرست تخصیص‌ها</div>
                      <div className="ans">{ex.text}</div>
                    </div>
                  </div>
                ))}
                {person.cells.filter((c) => c.state !== 'none').length === 0 && person.extras.length === 0 ? (
                  <p className="muted small">هیچ نظری برای این فرد ثبت نشده است.</p>
                ) : null}
              </div>
            </div>
          </>
        ) : null}
      </dialog>
    </>
  );
}
