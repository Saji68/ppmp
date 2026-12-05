'use client';

import { useEffect, useRef, useState } from 'react';
import { fa, jDateTime } from '@/lib/format';

export interface AdminUserRow {
  id: string;
  username: string;
  name: string;
  email: string | null;
  role: 'ADMIN' | 'VIEWER';
  active: boolean;
  mustChangePass: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

async function readJson(res: Response) {
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) throw new Error(data?.error || 'ارتباط با سرور برقرار نشد.');
  return data.data;
}

/** فهرست کاربران مدیریتی — افزودن، تغییر نقش/وضعیت، تنظیم رمز تازه، حذف. هرگز رمز/هش نمایش داده نمی‌شود */
export default function AdminUsersPanel({
  initialUsers,
  currentUserId,
}: {
  initialUsers: AdminUserRow[];
  currentUserId: string;
}) {
  const [users, setUsers] = useState(initialUsers);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [pwTarget, setPwTarget] = useState<AdminUserRow | null>(null);

  async function patchUser(id: string, patch: Record<string, unknown>) {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/users/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = await readJson(res);
      setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, ...data.user } : u)));
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ارتباط با سرور برقرار نشد.');
      return false;
    } finally {
      setBusyId(null);
    }
  }

  async function removeUser(u: AdminUserRow) {
    if (!window.confirm(`از حذف کاربر «${u.name}» مطمئن هستید؟ این کار قابل بازگشت نیست.`)) return;
    setBusyId(u.id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/users/${u.id}`, { method: 'DELETE' });
      await readJson(res);
      setUsers((prev) => prev.filter((x) => x.id !== u.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ارتباط با سرور برقرار نشد.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <div className="row" style={{ marginBottom: 10 }}>
        <span className="spacer" />
        <button type="button" className="btn primary sm" onClick={() => setAddOpen(true)}>
          + افزودن کاربر
        </button>
      </div>

      {error ? (
        <div className="notice err" role="alert">
          {error}
        </div>
      ) : null}

      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              <th>نام کاربری</th>
              <th>نام</th>
              <th>ایمیل</th>
              <th>نقش</th>
              <th>وضعیت</th>
              <th>آخرین ورود</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const isSelf = u.id === currentUserId;
              const busy = busyId === u.id;
              return (
                <tr key={u.id}>
                  <td className="nm">
                    {u.username}
                    {u.mustChangePass ? <div className="meta small muted">باید رمز را تغییر دهد</div> : null}
                  </td>
                  <td>{u.name}</td>
                  <td>{u.email || '—'}</td>
                  <td>
                    <select
                      className="select sm"
                      value={u.role}
                      disabled={busy || isSelf}
                      onChange={(e) => patchUser(u.id, { role: e.target.value })}
                    >
                      <option value="ADMIN">مدیر</option>
                      <option value="VIEWER">مشاهده‌گر</option>
                    </select>
                  </td>
                  <td>
                    {u.active ? <span className="tag t-ok">فعال</span> : <span className="tag t-lo">غیرفعال</span>}
                  </td>
                  <td className="nowrap">{jDateTime(u.lastLoginAt)}</td>
                  <td>
                    <div className="row" style={{ flexWrap: 'nowrap', gap: 6 }}>
                      <button
                        type="button"
                        className="btn ghost sm"
                        disabled={busy || (isSelf && u.active)}
                        onClick={() => patchUser(u.id, { active: !u.active })}
                        title={isSelf && u.active ? 'نمی‌توانید حساب خودتان را غیرفعال کنید' : undefined}
                      >
                        {u.active ? 'غیرفعال‌سازی' : 'فعال‌سازی'}
                      </button>
                      <button type="button" className="btn ghost sm" disabled={busy} onClick={() => setPwTarget(u)}>
                        تغییر رمز
                      </button>
                      <button
                        type="button"
                        className="btn sm danger"
                        disabled={busy || isSelf}
                        title={isSelf ? 'نمی‌توانید حساب خودتان را حذف کنید' : undefined}
                        onClick={() => removeUser(u)}
                      >
                        حذف
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <AddUserDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onCreated={(u) => {
          setUsers((prev) => [...prev, u].sort((a, b) => a.username.localeCompare(b.username)));
          setAddOpen(false);
        }}
      />
      <ChangePasswordDialog target={pwTarget} onClose={() => setPwTarget(null)} />
    </div>
  );
}

function AddUserDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (u: AdminUserRow) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [username, setUsername] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'ADMIN' | 'VIEWER'>('ADMIN');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open && !el.open) {
      setUsername('');
      setName('');
      setEmail('');
      setPassword('');
      setRole('ADMIN');
      setError(null);
      el.showModal();
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username, name, email: email.trim() || undefined, password, role }),
      });
      const data = await readJson(res);
      onCreated(data.user);
    } catch (e2) {
      setError(e2 instanceof Error ? e2.message : 'ارتباط با سرور برقرار نشد.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog className="modal" ref={dialogRef} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="hd">
          <h3 style={{ margin: 0 }}>افزودن کاربر مدیریتی</h3>
        </div>
        <div className="bd">
          <div className="field">
            <label htmlFor="u-username">نام کاربری (لاتین)</label>
            <input
              id="u-username"
              className="input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              minLength={3}
              maxLength={50}
              dir="ltr"
            />
          </div>
          <div className="field">
            <label htmlFor="u-name">نام کامل</label>
            <input id="u-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={200} />
          </div>
          <div className="field">
            <label htmlFor="u-email">ایمیل (اختیاری)</label>
            <input id="u-email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} dir="ltr" />
          </div>
          <div className="field">
            <label htmlFor="u-role">نقش</label>
            <select id="u-role" className="select" value={role} onChange={(e) => setRole(e.target.value as 'ADMIN' | 'VIEWER')}>
              <option value="ADMIN">مدیر</option>
              <option value="VIEWER">مشاهده‌گر</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="u-password">رمز عبور اولیه</label>
            <input
              id="u-password"
              type="password"
              className="input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              maxLength={200}
              dir="ltr"
            />
            <span className="hint">کاربر تازه در نخستین ورود موظف به تغییر رمز خواهد بود.</span>
          </div>
          {error ? (
            <div className="notice err" role="alert">
              {error}
            </div>
          ) : null}
        </div>
        <div className="ft">
          <button type="submit" className="btn primary" disabled={busy}>
            {busy ? 'در حال ثبت…' : 'ایجاد کاربر'}
          </button>
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>
            انصراف
          </button>
        </div>
      </form>
    </dialog>
  );
}

function ChangePasswordDialog({ target, onClose }: { target: AdminUserRow | null; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (target && !el.open) {
      setPassword('');
      setError(null);
      setDone(false);
      el.showModal();
    } else if (!target && el.open) {
      el.close();
    }
  }, [target]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!target) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/users/${target.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) throw new Error(data?.error || 'ارتباط با سرور برقرار نشد.');
      setDone(true);
    } catch (e2) {
      setError(e2 instanceof Error ? e2.message : 'ارتباط با سرور برقرار نشد.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog className="modal" ref={dialogRef} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="hd">
          <h3 style={{ margin: 0 }}>تنظیم رمز تازه — {target?.name}</h3>
        </div>
        <div className="bd">
          {done ? (
            <div className="notice info">رمز عبور با موفقیت تغییر کرد.</div>
          ) : (
            <div className="field">
              <label htmlFor="u-pw2">رمز عبور تازه</label>
              <input
                id="u-pw2"
                type="password"
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                maxLength={200}
                dir="ltr"
                autoFocus
              />
              <span className="hint">حداقل ۸ نویسه. کاربر باید در ورود بعدی از همین رمز استفاده کند.</span>
            </div>
          )}
          {error ? (
            <div className="notice err" role="alert">
              {error}
            </div>
          ) : null}
        </div>
        <div className="ft">
          {done ? (
            <button type="button" className="btn primary" onClick={onClose}>
              بستن
            </button>
          ) : (
            <>
              <button type="submit" className="btn primary" disabled={busy}>
                {busy ? 'در حال ثبت…' : 'ثبت رمز تازه'}
              </button>
              <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>
                انصراف
              </button>
            </>
          )}
        </div>
      </form>
    </dialog>
  );
}
