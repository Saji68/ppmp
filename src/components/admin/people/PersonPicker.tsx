'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { fa } from '@/lib/format';

export interface PersonPickerEmployee {
  id: string;
  fullName: string;
  personnelCode: string | null;
  orgUnitName: string | null;
}

interface PersonPickerProps {
  /** شناسهٔ فرد انتخاب‌شده، یا null اگر خالی است */
  value: string | null;
  onChange: (id: string | null, employee: PersonPickerEmployee | null) => void;
  /** شناسه‌هایی که نباید در نتایج جست‌وجو نمایش داده شوند */
  exclude?: string[];
  placeholder?: string;
  /** افراد غیرفعال/آرشیوشده هم در نتایج نمایش داده شوند */
  includeInactive?: boolean;
  disabled?: boolean;
}

/**
 * ترکیب‌باکس جست‌وجوی افراد — روی /api/admin/employees?q= کار می‌کند.
 * قصد استفادهٔ مجدد در بخش‌های دیگر سامانه را دارد؛ به همین دلیل props آن عمومی
 * نگه داشته شده (فقط شناسه + رویداد تغییر).
 */
export default function PersonPicker({
  value,
  onChange,
  exclude,
  placeholder,
  includeInactive,
  disabled,
}: PersonPickerProps) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reqRef = useRef(0);

  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [options, setOptions] = useState<PersonPickerEmployee[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [selected, setSelected] = useState<PersonPickerEmployee | null>(null);

  const excludeKey = (exclude ?? []).join(',');

  /* بازخوانی برچسب فرد وقتی value از بیرون تغییر می‌کند (مثلاً بارگذاری اولیه) */
  useEffect(() => {
    let cancelled = false;
    if (!value) {
      setSelected(null);
      return;
    }
    (async () => {
      try {
        const res = await fetch(`/api/admin/employees?ids=${encodeURIComponent(value)}&limit=1`);
        const data = await res.json();
        if (!cancelled && data.ok && data.data.employees[0]) {
          setSelected(data.data.employees[0]);
        }
      } catch {
        /* اگر واکشی نام ناموفق شود، شناسهٔ انتخاب‌شده هم‌چنان معتبر می‌ماند */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [value]);

  useEffect(() => {
    function onDocDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, []);

  function runSearch(q: string) {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      const myReq = ++reqRef.current;
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (q.trim()) params.set('q', q.trim());
        params.set('limit', '20');
        if (excludeKey) params.set('exclude', excludeKey);
        if (includeInactive) params.set('includeInactive', '1');
        const res = await fetch(`/api/admin/employees?${params.toString()}`);
        const data = await res.json();
        if (myReq !== reqRef.current) return;
        if (data.ok) {
          setOptions(data.data.employees);
          setActiveIndex(data.data.employees.length ? 0 : -1);
        } else {
          setOptions([]);
        }
      } catch {
        if (myReq === reqRef.current) setOptions([]);
      } finally {
        if (myReq === reqRef.current) setLoading(false);
      }
    }, 200);
  }

  function openList() {
    setOpen(true);
    runSearch(query);
  }

  function pick(emp: PersonPickerEmployee | null) {
    setSelected(emp);
    setQuery('');
    setOpen(false);
    setOptions([]);
    setActiveIndex(-1);
    onChange(emp ? emp.id : null, emp);
  }

  const displayValue = open ? query : selected ? selected.fullName : '';

  return (
    <div className="ppl-pp" ref={rootRef}>
      <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
        <input
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
          className="input"
          disabled={disabled}
          placeholder={selected ? selected.fullName : placeholder || 'جست‌وجوی نام یا کد پرسنلی…'}
          value={displayValue}
          onFocus={openList}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            runSearch(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              if (!open) openList();
              else setActiveIndex((i) => Math.min(i + 1, options.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActiveIndex((i) => Math.max(i - 1, 0));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              if (activeIndex >= 0 && options[activeIndex]) pick(options[activeIndex]);
            } else if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
        />
        {value ? (
          <button type="button" className="btn ghost sm" disabled={disabled} onClick={() => pick(null)} aria-label="پاک‌کردن انتخاب">
            ✕
          </button>
        ) : null}
      </div>

      {open ? (
        <ul id={listId} role="listbox" className="ppl-pp-list">
          {loading ? (
            <li className="ppl-pp-empty">در حال جست‌وجو…</li>
          ) : options.length === 0 ? (
            <li className="ppl-pp-empty">فردی یافت نشد.</li>
          ) : (
            options.map((o, i) => (
              <li
                key={o.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === activeIndex}
                className={'ppl-pp-opt' + (i === activeIndex ? ' on' : '')}
                onMouseEnter={() => setActiveIndex(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(o);
                }}
              >
                <b>{o.fullName}</b>
                <span className="muted small">
                  {[o.personnelCode ? `کد ${fa(o.personnelCode)}` : null, o.orgUnitName].filter(Boolean).join(' • ')}
                </span>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
