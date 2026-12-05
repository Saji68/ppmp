'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { fa } from '@/lib/format';

export interface TagChipDef {
  name: string;
  count: number;
}

/**
 * چیپ‌های تگ در نوار فیلتر داشبورد تحلیلی. کلیک روی یک چیپ فیلتر `tag` را در
 * آدرس صفحه تنظیم/پاک می‌کند و بقیهٔ پارامترها (دوره، جست‌وجو) را نگه می‌دارد؛
 * دقیقاً مثل نسخهٔ قبلی، انتخاب یک تگ همیشه به تب «تحلیل و تگ‌ها» می‌رود.
 */
export default function TagChips({ chips }: { chips: TagChipDef[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const active = searchParams.get('tag') || '';

  function toggle(name: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (active === name) params.delete('tag');
    else params.set('tag', name);
    params.set('tab', 'analysis');
    router.push(`${pathname}?${params.toString()}`);
  }

  return (
    <>
      {chips.map((c) => (
        <button
          key={c.name}
          type="button"
          className="chip"
          aria-pressed={active === c.name ? 'true' : 'false'}
          onClick={() => toggle(c.name)}
        >
          {c.name} ({fa(c.count)})
        </button>
      ))}
    </>
  );
}
