'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const NAV: { href: string; label: string; icon: string; group?: string }[] = [
  { href: '/admin', label: 'داشبورد', icon: 'M4 13h6V4H4v9Zm0 7h6v-5H4v5Zm10 0h6V11h-6v9Zm0-16v5h6V4h-6Z' },
  { href: '/admin/employees', label: 'افراد', icon: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm13 10v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75', group: 'داده‌های پایه' },
  { href: '/admin/relationships', label: 'روابط ارزیابی', icon: 'M12 3v4m0 10v4M3 12h4m10 0h4M6.3 6.3l2.8 2.8m5.8 5.8 2.8 2.8m0-11.4-2.8 2.8m-5.8 5.8-2.8 2.8' },
  { href: '/admin/cycles', label: 'دوره‌های ارزیابی', icon: 'M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z', group: 'اجرای ارزیابی' },
  { href: '/admin/assignments', label: 'تخصیص ارزیاب‌ها', icon: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11' },
  { href: '/admin/evaluations', label: 'نظرهای ثبت‌شده', icon: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10Z' },
  { href: '/admin/analytics', label: 'داشبورد تحلیلی', icon: 'M3 3v18h18M7 15l3-4 3 3 5-7', group: 'تحلیل و گزارش' },
  { href: '/admin/reports', label: 'گزارش فردی', icon: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6ZM14 2v6h6M9 13h6M9 17h4' },
  { href: '/admin/imports', label: 'ورود داده', icon: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3', group: 'ابزارها' },
  { href: '/admin/settings', label: 'تنظیمات', icon: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.5 7.5 0 0 0-2-1.2L14.5 2h-4l-.4 2.6c-.7.3-1.4.7-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1c.6.5 1.3.9 2 1.2l.4 2.6h4l.4-2.6c.7-.3 1.4-.7 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z' },
];

export default function Sidebar({ user }: { user: { name: string; role: string } }) {
  const path = usePathname() || '';
  const isActive = (href: string) =>
    href === '/admin' ? path === '/admin' : path === href || path.startsWith(href + '/');

  return (
    <nav className="side" aria-label="منوی اصلی">
      <div className="side-brand">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/assets/mark.png" alt="" />
        <div>
          <b>سامانه تجربه همکاری</b>
          <span>پنل مدیریت</span>
        </div>
      </div>

      {NAV.map((item) => (
        <div key={item.href}>
          {item.group ? <div className="side-group">{item.group}</div> : null}
          <Link
            href={item.href}
            className="nav"
            aria-current={isActive(item.href) ? 'page' : undefined}
          >
            <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={item.icon} />
            </svg>
            <span>{item.label}</span>
          </Link>
        </div>
      ))}

      <div className="side-foot">
        <div style={{ marginBottom: 6 }}>
          <b style={{ color: 'var(--ink-2)' }}>{user.name}</b>
          <br />
          {user.role === 'ADMIN' ? 'مدیر سامانه' : 'دسترسی مشاهده'}
        </div>
        <form action="/api/admin/logout" method="post">
          <button className="btn sm" type="submit">
            خروج از حساب
          </button>
        </form>
      </div>
    </nav>
  );
}
