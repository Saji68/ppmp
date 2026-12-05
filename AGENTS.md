# قراردادهای توسعه — سامانه تجربه همکاری

> این فایل راهنمای داخلی توسعه است. پیش از نوشتن هر فایل تازه بخوانیدش.

## پشته

- Next.js 15 (App Router) + React 19 + TypeScript — یک کدبیس، بدون Backend جدا
- Drizzle ORM + PostgreSQL (بدون Prisma؛ موتور باینری ندارد و آفلاین نصب می‌شود)
- اعتبارسنجی ورودی: `zod` — هیچ ورودی بدون اعتبارسنجی در Backend پذیرفته نمی‌شود
- بدون Tailwind و بدون کتابخانهٔ UI؛ استایل‌ها در `src/app/globals.css` هستند
- بدون کتابخانهٔ نمودار؛ نمودارها با CSS/SVG ساخته می‌شوند (مثل نسخهٔ قبلی داشبورد)
- **بدون افزودن وابستگی تازه** مگر ضرورت واقعی

## محیط توسعه

```
DATABASE_URL=postgresql://postgres@localhost:5433/collab_experience
npx tsx scripts/seed.ts     # دادهٔ نمونه (ادمین: admin / Admin@12345)
npx tsc --noEmit            # پیش از پایان کار حتماً اجرا شود
```

## قواعد کد

1. **زبان رابط کاربری فارسی است.** هر متنی که کاربر می‌بیند فارسی و روان باشد؛
   نه ترجمهٔ تحت‌اللفظی. اعداد با `fa()` از `@/lib/format` فارسی شوند.
2. چیدمان کامل RTL است (در `layout.tsx` تنظیم شده). از `inline-start/end` استفاده
   کنید، نه `left/right`.
3. صفحه‌ها Server Component باشند و داده را مستقیم از `db` بخوانند.
   تعامل (فرم، دکمه، فیلتر زنده) در Client Component جدا با `'use client'`.
4. تغییر داده فقط از طریق Route Handler در `src/app/api/**` انجام شود:
   - `handler()` برای پوشش خطا
   - `requireApiWriter(req)` برای عملیات تغییردهنده (نقش ADMIN)
   - `requireApiUser(req)` برای خواندن
   - `parseBody(req, schema)` برای اعتبارسنجی
   - `ok(data)` / `ApiError(msg, status)` برای پاسخ
   - پس از هر تغییر مهم `audit({...})` را صدا بزنید
5. صفحه‌های پنل زیر `src/app/admin/(panel)/` می‌آیند (احراز هویت در layout انجام شده).
6. هرگز رمز، توکن یا داشبورد را در کلاینت hard-code نکنید.
7. کامنت‌های کد فارسی و توضیح‌دهندهٔ «چرا» باشند، نه تکرار کد.

## کلاس‌های CSS آماده (در globals.css)

| کاربرد | کلاس |
|---|---|
| دکمه | `btn`, `btn primary`, `btn ghost`, `btn danger`, `btn sm` |
| ورودی | `input`, `select`, `textarea`, `field` (پوشش label+input), `hint`, `err` |
| کارت | `panel` (+ `h3`, `.hint`) |
| پیام | `notice`, `notice err`, `notice info`, `notice plain` |
| جدول | `tablewrap` > `table` > `thead th` / `td.num` / `td.nm` / `.empty` |
| شاخص | `kpis` > `kpi` (+ `.k`, `.v`, `.s`, `.alert`), `statgrid` > `stat` |
| تگ | `tag t-hi | t-lo | t-diff | t-conf | t-ok | t-mute | t-brand` |
| تحلیل متن | `lean ln-pos | ln-neg | ln-mix | ln-neu` |
| فیلتر | `filters`, `chip` (+`.on`), `seg`, `search`, `flabel`, `sep` |
| تب | `tabs` > `tab[aria-current=page]` (+ `.cnt`) |
| سربرگ صفحه | `pagehead` (+ `.acts`) |
| نمودار | `dist`, `tagbars/tagbar`, `hist*`, `bandrow`, `insights/ins k-*` |
| فرم عمومی | `pub`, `pub-top`, `pub-body`, `pub-card`, `steps/step`, `qcard`, `opts/opt`, `pickrow` |
| چیدمان | `grid2`, `grid3`, `row`, `spacer`, `muted`, `small`, `nowrap`, `mt8/mt14/mt20` |
| کپی لینک | `copybox` |
| مودال | `dialog.modal` (+ `.hd`, `.bd`, `.ft`) |

اگر کلاس تازه‌ای لازم شد، آن را به انتهای `globals.css` در بخش خودتان اضافه کنید و
نام آن را با پیشوند حوزه‌تان بیاورید تا با بقیه تداخل نکند.

## ماژول‌های آماده

```ts
import { db, schema } from '@/db';
import { employees, relationships, evaluationCycles, ... } from '@/db/schema';

import { requireAdmin, requireWriter, getSessionUser } from '@/lib/auth';
import { handler, ok, fail, ApiError, parseBody, parseQuery,
         requireApiUser, requireApiWriter, clientIp, assertSameOrigin } from '@/lib/api';
import { audit } from '@/lib/audit';
import { enforceRateLimit } from '@/lib/ratelimit';
import { randomToken, sha256, hashIp, hashPassword } from '@/lib/crypto';

import { fa, pct, num, jDate, jDateTime, jYear,
         RELATION_LABEL, CYCLE_STATUS_LABEL, ASSIGNMENT_STATUS_LABEL,
         DECISION_LABEL, SOURCE_LABEL, TAG_CLASS, LEAN_CLASS, dotClass } from '@/lib/format';

import { analyzeCycle, listCycles, defaultCycleId } from '@/lib/analytics/load';
import { compute, distribution, describe, histogram, BANDS, bandOf, pc,
         TAGS, TAG_ORDER, roleLabel } from '@/lib/analytics';
import { sentiment, LEAN_LABEL } from '@/lib/analytics/sentiment';
import { SCALES, scoreOf, pctOf } from '@/lib/analytics/scales';
import { parseJiraDate, toJalaliDate, jalaliStringToDate } from '@/lib/analytics/jalali';
import { normText, bestFaFor, canonicalMap, simFaFa } from '@/lib/analytics/text';

import { createDefaultQuestions, generateAssignments, cloneCycle,
         addAllActiveEmployees } from '@/lib/cycles';
import { submitEvaluation, deleteEvaluation, getFormQuestions } from '@/lib/evaluations';
```

## نکته‌های دامنه

- نمرهٔ هر ارزیابی **درصد** است (۰ تا ۱۰۰)، نه سطح؛ چون طول مقیاس فرم‌ها متفاوت است.
- نمرهٔ نهایی = `weightManager × نمرهٔ مدیر + weightStakeholder × میانگین ذی‌نفعان`
  (اگر یک طرف نظری نداده باشد، وزن طرف دیگر ۱ می‌شود).
- تگ‌های خودکار (`نمرهٔ بالای مشکوک`، `نمرهٔ پایین مشکوک`، `اختلاف نظر`،
  `تناقض متن و نمره`، `طبیعی`، `داده ناکافی`، `بدون نظر`) در زمان تحلیل محاسبه
  می‌شوند و در دیتابیس ذخیره نمی‌شوند.
- محرمانگی: متن نظرها فقط در پنل ادمین دیده می‌شود. اگر
  `cycle.anonymity === 'ANONYMOUS'` است، در گزارش‌ها به‌جای نام ارزیاب فقط نوع
  رابطه نمایش داده شود.
