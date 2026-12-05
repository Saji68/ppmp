import { redirect } from 'next/navigation';
import LoginForm from '@/components/admin/LoginForm';
import ThemeToggle from '@/components/ThemeToggle';
import { getSessionUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  const user = await getSessionUser();
  if (user) redirect('/admin');

  return (
    <div className="pub">
      <header className="pub-top">
        <div className="in">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/mark.png" alt="کارگزاری مفید" />
          <div style={{ flex: 1 }}>
            <h1 className="display">سامانه تجربه همکاری</h1>
            <p>ورود مدیر سامانه</p>
          </div>
          <ThemeToggle />
        </div>
      </header>
      <main className="pub-body" style={{ maxWidth: 440 }}>
        <div className="pub-card">
          <h2 className="display">ورود به پنل مدیریت</h2>
          <p className="lead">
            ثبت نظر برای همکاران نیازی به ورود ندارد؛ این صفحه فقط برای مدیر سامانه است.
          </p>
          <LoginForm />
        </div>
      </main>
      <footer className="app">سامانه داخلی ارزیابی عملکرد و تجربه همکاری</footer>
    </div>
  );
}
