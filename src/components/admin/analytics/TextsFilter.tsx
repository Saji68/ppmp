'use client';

import { useState } from 'react';
import { fa } from '@/lib/format';

export interface TextRow {
  personId: string;
  target: string;
  evaluatorLabel: string;
  role: string;
  score: number | null;
  scoreLabel: string;
  dotClass: string;
  leanLabel: string | null;
  leanClass: string | null;
  conflict: boolean;
  comment: string;
}

export interface TextsFilterProps {
  rows: TextRow[];
  totalCount: number;
  avgLen: number;
  conflictCount: number;
  leanCount: { pos: number; neg: number; mixed: number; neutral: number };
}

/**
 * تب «توضیحات» — سوئیچ «فقط تناقض‌ها» کاملاً سمت کلاینت و روی دادهٔ
 * ازپیش‌واکشی‌شده از سرور عمل می‌کند، بدون رفت‌وبرگشت به سرور.
 */
export default function TextsFilter({ rows, totalCount, avgLen, conflictCount, leanCount }: TextsFilterProps) {
  const [onlyConflict, setOnlyConflict] = useState(false);
  const list = onlyConflict ? rows.filter((r) => r.conflict) : rows;

  return (
    <div>
      <div className="filters" style={{ marginTop: 0, marginBottom: 14 }}>
        <span className="flabel">
          {fa(totalCount)} توضیح ثبت شده — میانگین {fa(avgLen)} نویسه
        </span>
        <span className="sep" />
        <button type="button" className="chip" aria-pressed={onlyConflict ? 'true' : 'false'} onClick={() => setOnlyConflict((v) => !v)}>
          فقط تناقض‌ها ({fa(conflictCount)})
        </button>
        <span className="flabel">
          مثبت {fa(leanCount.pos)} · دوسویه {fa(leanCount.mixed)} · منفی {fa(leanCount.neg)} · خنثی {fa(leanCount.neutral)}
        </span>
      </div>

      {list.length === 0 ? (
        <div className="panel empty">موردی با این فیلتر پیدا نشد.</div>
      ) : (
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>دربارهٔ</th>
                <th>ارزیاب</th>
                <th className="num">نقش</th>
                <th className="num">نمره</th>
                <th className="num">بار متن</th>
                <th>متن توضیح</th>
              </tr>
            </thead>
            <tbody>
              {list.map((r, i) => (
                <tr key={`${r.personId}-${i}`} className={`clickable${r.conflict ? ' rowconf' : ''}`} data-person-id={r.personId}>
                  <td className="nm">{r.target}</td>
                  <td>{r.evaluatorLabel}</td>
                  <td className="num">{r.role}</td>
                  <td className="num">
                    <span className={`dot ${r.dotClass}`} title={r.comment}>
                      {r.scoreLabel}
                    </span>
                  </td>
                  <td className="num">
                    {r.leanLabel ? (
                      <span className={`lean ${r.leanClass}${r.conflict ? ' conf' : ''}`}>
                        {r.leanLabel}
                        {r.conflict ? ' ⚠' : ''}
                      </span>
                    ) : null}
                  </td>
                  <td>
                    <span className="qt3">{r.comment}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
