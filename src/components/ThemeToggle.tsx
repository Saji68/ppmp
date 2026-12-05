'use client';

export default function ThemeToggle({ className = 'btn ghost' }: { className?: string }) {
  return (
    <button
      type="button"
      className={className}
      aria-label="تغییر تم روشن و تیره"
      onClick={() => {
        const cur = document.documentElement.getAttribute('data-theme');
        const isDark = cur ? cur === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches;
        const next = isDark ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next);
        try {
          localStorage.setItem('ce:theme', next);
        } catch {
          /* حافظهٔ مرورگر در دسترس نیست — مشکلی نیست */
        }
      }}
    >
      ◑ تم
    </button>
  );
}
