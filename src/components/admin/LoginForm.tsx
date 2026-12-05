'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

export default function LoginForm() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'ورود ناموفق بود.');
        setBusy(false);
        return;
      }
      router.replace('/admin');
      router.refresh();
    } catch {
      setError('ارتباط با سرور برقرار نشد.');
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <div className="field">
        <label htmlFor="u">نام کاربری</label>
        <input
          id="u"
          className="input"
          autoComplete="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          required
          autoFocus
          dir="ltr"
          style={{ textAlign: 'left' }}
        />
      </div>
      <div className="field">
        <label htmlFor="p">رمز عبور</label>
        <input
          id="p"
          className="input"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          dir="ltr"
          style={{ textAlign: 'left' }}
        />
      </div>

      {error ? (
        <div className="notice err" role="alert" style={{ marginBottom: 12 }}>
          {error}
        </div>
      ) : null}

      <button className="btn primary" type="submit" disabled={busy} style={{ width: '100%', justifyContent: 'center', padding: '10px' }}>
        {busy ? 'در حال ورود…' : 'ورود'}
      </button>
    </form>
  );
}
