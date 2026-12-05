# PPMP — Cloud deployment / نسخهٔ ۲.۱

راهنمای کامل فارسی، با فونت جاسازی‌شده:
**[docs/PPMP-Cloud-Guide-FA.html](docs/PPMP-Cloud-Guide-FA.html)**
فایل را دانلود و در مرورگر باز کنید. شامل مراحل GitHub، Cloudflare Workers، Supabase، انتقال داده، دامنه و رفع خطاست.

## روش انتشار

- کد در مخزن **Private** و در ریشهٔ شاخهٔ `main` قرار بگیرد.
- Worker با نام `ppmp` بسازید؛ نام آن در هر دو فیلد `name` و `services[0].service` از `wrangler.jsonc` یکسان است.
- Secretهای GitHub: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `DATABASE_URL`, `MIGRATION_DATABASE_URL`, `SESSION_SECRET`, `ADMIN_PASSWORD`.
- Variable اجباری: `APP_BASE_URL` با آدرس واقعی HTTPS سایت و بدون مسیر.
- Variableهای اختیاری: `ADMIN_USERNAME` و `ADMIN_NAME`.
- `DATABASE_URL`: اتصال Supabase Transaction pooler، معمولاً پورت 6543.
- `MIGRATION_DATABASE_URL`: اتصال همان پروژه با Session pooler، معمولاً پورت 5432.
- ابتدا workflow با نام **Database setup or admin reset**، گزینهٔ `initialize`.
- سپس **Deploy PPMP to Cloudflare**.
- برای انتقال داده، ابتدا `migrate-only`؛ جزئیات در راهنماست.

هیچ `.env` واقعی یا رمز، توکن و نسخهٔ پشتیبان را در GitHub قرار ندهید.
این نسخه از Supabase به‌عنوان PostgreSQL سمت سرور استفاده می‌کند؛ Supabase Auth و کلیدهای مرورگر لازم نیستند.

## فرمان‌های توسعه

Node.js 24 توصیه می‌شود. حداقل نسخهٔ ابزار انتشار Node.js 22 است.

```bash
npm ci
npm run typecheck
npm run test:cloud
npm run cf:build
npx wrangler deploy --dry-run
```

ساخت نسخهٔ Cloudflare به اتصال واقعی دیتابیس یا رمز نیاز ندارد.
برای اجرای محلی `npm run dev` همچنان قابل استفاده است. تنظیمات محلی را از `.env.example` بردارید.
برای استقرار از گردش‌کار GitHub استفاده کنید؛ رمزهای runtime با کد و در همان انتشار ارسال می‌شوند.

## داده و امنیت

Migration دوم RLS را روی ۲۱ جدول فعال می‌کند؛ نقش‌های `anon` و `authenticated` به جدول‌های برنامه دسترسی ندارند. مجوزهای مدیر و ارزیاب در API سرور بررسی می‌شوند.
راه‌اندازی اولیه رمز مدیر موجود را تغییر نمی‌دهد؛ `reset-admin` عملیات جداگانه است.
هیچ دادهٔ نمونه‌ای در workflowهای تولید وارد نمی‌شود.

```bash
npm run db:export -- backups/ppmp-data.json
npm run db:import -- backups/ppmp-data.json
```

ابزار import فقط به مقصد کاملاً خالی و migration‌شده می‌نویسد. خروجی شامل داده‌های ۱۹ جدول است؛ نشست‌ها و شمارندهٔ درخواست‌ها منتقل نمی‌شوند. راهنمای HTML را پیش از انتقال بخوانید.

این کد آمادهٔ انتشار است و به‌خودی‌خود به معنی استقرار روی حساب شما نیست. تست نهایی روی اینترنت و حساب‌های واقعی طبق چک‌لیست راهنما انجام شود.
جزئیات آزمون نسخه در `docs/VALIDATION.md` آمده است. راهنمای محلی قدیمی در `docs/README-LOCAL-LEGACY.md` نگهداری شده است.
