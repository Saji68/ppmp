'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { fa, RELATION_LABEL } from '@/lib/format';
import PersonPicker, { type PersonPickerEmployee } from './PersonPicker';

export interface RelationshipRow {
  id: string;
  type: string;
  active: boolean;
  note: string | null;
  createdAt: string;
  evaluatorId: string;
  evaluatorName: string;
  evaluatorCode: string | null;
  targetId: string;
  targetName: string;
  targetCode: string | null;
  targetUnitName: string | null;
}

interface OrgUnitOption {
  id: string;
  name: string;
}

interface RelationshipTableProps {
  initialItems: RelationshipRow[];
  initialTotal: number;
  pageSize: number;
  orgUnits: OrgUnitOption[];
}

const TYPE_OPTIONS: { value: string; label: string }[] = [
  { value: 'MANAGER', label: RELATION_LABEL.MANAGER },
  { value: 'STAKEHOLDER', label: RELATION_LABEL.STAKEHOLDER },
  { value: 'PEER', label: RELATION_LABEL.PEER },
  { value: 'SELF', label: RELATION_LABEL.SELF },
  { value: 'OTHER', label: RELATION_LABEL.OTHER },
];

interface LoadArgs {
  page?: number;
  type?: string;
  q?: string;
  evaluatorId?: string;
  targetId?: string;
  orgUnitId?: string;
}

/** بخش تعاملی صفحهٔ روابط ارزیابی: فیلترها، جست‌وجو، افزودن و حذف */
export default function RelationshipTable({ initialItems, initialTotal, pageSize, orgUnits }: RelationshipTableProps) {
  const router = useRouter();
  const [items, setItems] = useState(initialItems);
  const [total, setTotal] = useState(initialTotal);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [type, setType] = useState('');
  const [q, setQ] = useState('');
  const [evaluator, setEvaluator] = useState<PersonPickerEmployee | null>(null);
  const [target, setTarget] = useState<PersonPickerEmployee | null>(null);
  const [orgUnitId, setOrgUnitId] = useState('');

  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const reqRef = useRef(0);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(
    async (next: LoadArgs) => {
      const p = next.page ?? page;
      const t = next.type ?? type;
      const qq = next.q ?? q;
      const evId = 'evaluatorId' in next ? next.evaluatorId : evaluator?.id;
      const tgId = 'targetId' in next ? next.targetId : target?.id;
      const ou = next.orgUnitId ?? orgUnitId;

      const myReq = ++reqRef.current;
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        params.set('page', String(p));
        params.set('pageSize', String(pageSize));
        if (t) params.set('type', t);
        if (qq.trim()) params.set('q', qq.trim());
        if (evId) params.set('evaluatorId', evId);
        if (tgId) params.set('targetId', tgId);
        if (ou) params.set('orgUnitId', ou);
        const res = await fetch(`/api/admin/relationships?${params.toString()}`);
        const data = await res.json();
        if (myReq !== reqRef.current) return;
        if (!res.ok || !data.ok) {
          setError(data.error || 'دریافت فهرست روابط ناموفق بود.');
          return;
        }
        setItems(data.data.relationships);
        setTotal(data.data.total);
        setPage(p);
      } catch {
        if (myReq === reqRef.current) setError('ارتباط با سرور برقرار نشد.');
      } finally {
        if (myReq === reqRef.current) setLoading(false);
      }
    },
    [page, type, q, evaluator, target, orgUnitId, pageSize],
  );

  function onQChange(v: string) {
    setQ(v);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => load({ page: 1, q: v }), 200);
  }

  function resetFilters() {
    setType('');
    setQ('');
    setEvaluator(null);
    setTarget(null);
    setOrgUnitId('');
    load({ page: 1, type: '', q: '', evaluatorId: undefined, targetId: undefined, orgUnitId: '' });
  }

  async function removeRow(id: string) {
    if (!window.confirm('از حذف این رابطه مطمئن هستید؟')) return;
    setDeletingId(id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/relationships/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'حذف رابطه ناموفق بود.');
        return;
      }
      await load({ page });
      router.refresh();
    } catch {
      setError('ارتباط با سرور برقرار نشد.');
    } finally {
      setDeletingId(null);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasFilters = Boolean(type || q || evaluator || target || orgUnitId);

  return (
    <div>
      <div className="filters">
        <select
          className="select"
          style={{ maxWidth: 170 }}
          value={type}
          onChange={(e) => {
            setType(e.target.value);
            load({ page: 1, type: e.target.value });
          }}
          aria-label="نوع رابطه"
        >
          <option value="">همهٔ انواع رابطه</option>
          {TYPE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>

        <div style={{ minWidth: 190 }}>
          <PersonPicker
            value={evaluator?.id ?? null}
            onChange={(id, emp) => {
              setEvaluator(emp);
              load({ page: 1, evaluatorId: id ?? undefined });
            }}
            placeholder="ارزیاب…"
            includeInactive
          />
        </div>

        <div style={{ minWidth: 190 }}>
          <PersonPicker
            value={target?.id ?? null}
            onChange={(id, emp) => {
              setTarget(emp);
              load({ page: 1, targetId: id ?? undefined });
            }}
            placeholder="فرد ارزیابی‌شونده…"
            includeInactive
          />
        </div>

        <select
          className="select"
          style={{ maxWidth: 180 }}
          value={orgUnitId}
          onChange={(e) => {
            setOrgUnitId(e.target.value);
            load({ page: 1, orgUnitId: e.target.value });
          }}
          aria-label="واحد سازمانی فرد"
        >
          <option value="">همهٔ واحدها</option>
          {orgUnits.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>

        <input
          type="search"
          className="search"
          placeholder="جست‌وجوی نام یا کد پرسنلی…"
          value={q}
          onChange={(e) => onQChange(e.target.value)}
          aria-label="جست‌وجو"
        />

        {hasFilters ? (
          <button type="button" className="btn ghost sm" onClick={resetFilters}>
            پاک‌کردن فیلترها
          </button>
        ) : null}

        <span className="spacer" />
        <button type="button" className="btn primary sm" onClick={() => setDialogOpen(true)}>
          + افزودن رابطه
        </button>
      </div>

      <p className="sub">{loading ? 'در حال به‌روزرسانی…' : `${fa(total)} رابطه یافت شد.`}</p>

      {error ? (
        <div className="notice err" role="alert">
          {error}
        </div>
      ) : null}

      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              <th>ارزیاب</th>
              <th>نوع رابطه</th>
              <th>فرد ارزیابی‌شونده</th>
              <th>واحد فرد</th>
              <th>یادداشت</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={6} className="empty">
                  با این فیلترها رابطه‌ای یافت نشد. فیلترها را تغییر دهید یا رابطهٔ تازه‌ای اضافه کنید.
                </td>
              </tr>
            ) : (
              items.map((r) => (
                <tr key={r.id}>
                  <td className="nm">
                    <Link href={`/admin/employees/${r.evaluatorId}`}>{r.evaluatorName}</Link>
                    {r.evaluatorCode ? <div className="meta small muted">کد {fa(r.evaluatorCode)}</div> : null}
                  </td>
                  <td>
                    <span className="tag t-brand">{RELATION_LABEL[r.type] ?? r.type}</span>
                  </td>
                  <td className="nm">
                    <Link href={`/admin/employees/${r.targetId}`}>{r.targetName}</Link>
                    {r.targetCode ? <div className="meta small muted">کد {fa(r.targetCode)}</div> : null}
                  </td>
                  <td>{r.targetUnitName ?? '—'}</td>
                  <td className="qt">{r.note || '—'}</td>
                  <td>
                    <button
                      type="button"
                      className="btn sm danger"
                      disabled={deletingId === r.id}
                      onClick={() => removeRow(r.id)}
                    >
                      حذف
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 ? (
        <div className="pager">
          <button type="button" className="btn sm" disabled={page <= 1 || loading} onClick={() => load({ page: page - 1 })}>
            قبلی
          </button>
          <span className="muted small">
            صفحهٔ {fa(page)} از {fa(totalPages)}
          </span>
          <button
            type="button"
            className="btn sm"
            disabled={page >= totalPages || loading}
            onClick={() => load({ page: page + 1 })}
          >
            بعدی
          </button>
        </div>
      ) : null}

      <AddRelationshipDialog
        open={dialogOpen}
        dialogRef={dialogRef}
        onClose={() => setDialogOpen(false)}
        onCreated={() => {
          setDialogOpen(false);
          load({ page: 1 });
          router.refresh();
        }}
      />
    </div>
  );
}

function AddRelationshipDialog({
  open,
  dialogRef,
  onClose,
  onCreated,
}: {
  open: boolean;
  dialogRef: React.RefObject<HTMLDialogElement | null>;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [type, setType] = useState('STAKEHOLDER');
  const [evaluator, setEvaluator] = useState<PersonPickerEmployee | null>(null);
  const [target, setTarget] = useState<PersonPickerEmployee | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open && !el.open) {
      setType('STAKEHOLDER');
      setEvaluator(null);
      setTarget(null);
      setNote('');
      setError(null);
      el.showModal();
    } else if (!open && el.open) {
      el.close();
    }
  }, [open, dialogRef]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!evaluator || !target) {
      setError('ارزیاب و فرد ارزیابی‌شونده را انتخاب کنید.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/relationships', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ evaluatorId: evaluator.id, targetId: target.id, type, note: note.trim() || null }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'ثبت رابطه ناموفق بود.');
        setBusy(false);
        return;
      }
      setBusy(false);
      onCreated();
    } catch {
      setError('ارتباط با سرور برقرار نشد.');
      setBusy(false);
    }
  }

  return (
    <dialog className="modal" ref={dialogRef} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="hd">
          <h3 style={{ margin: 0 }}>افزودن رابطهٔ ارزیابی</h3>
        </div>
        <div className="bd">
          <div className="field">
            <label htmlFor="rel-type">نوع رابطه</label>
            <select id="rel-type" className="select" value={type} onChange={(e) => setType(e.target.value)}>
              {TYPE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>ارزیاب</label>
            <PersonPicker value={evaluator?.id ?? null} onChange={(_, emp) => setEvaluator(emp)} placeholder="جست‌وجوی ارزیاب…" />
          </div>
          <div className="field">
            <label>فرد ارزیابی‌شونده</label>
            <PersonPicker value={target?.id ?? null} onChange={(_, emp) => setTarget(emp)} placeholder="جست‌وجوی فرد…" />
          </div>
          <div className="field">
            <label htmlFor="rel-note">یادداشت (اختیاری)</label>
            <input id="rel-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
          </div>
          {error ? (
            <div className="notice err" role="alert">
              {error}
            </div>
          ) : null}
        </div>
        <div className="ft">
          <button type="submit" className="btn primary" disabled={busy}>
            {busy ? 'در حال ثبت…' : 'ثبت رابطه'}
          </button>
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>
            انصراف
          </button>
        </div>
      </form>
    </dialog>
  );
}
