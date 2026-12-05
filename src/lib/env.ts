import { normalizeAppUrl } from './appUrl';

/**
 * خواندن و اعتبارسنجی متغیرهای محیطی.
 * هیچ مقدار حساسی نباید در کد یا در Frontend هاردکد شود.
 */

function required(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (!v) {
    throw new Error(
      `متغیر محیطی «${name}» تنظیم نشده است. فایل .env را از روی .env.example بسازید.`,
    );
  }
  return v;
}

export const env = {
  get databaseUrl() {
    return required('DATABASE_URL');
  },
  get sessionSecret() {
    const s = required('SESSION_SECRET');
    if (process.env.NODE_ENV === 'production' && s.length < 32) {
      throw new Error('SESSION_SECRET باید در محیط production حداقل ۳۲ کاراکتر باشد.');
    }
    return s;
  },
  get baseUrl() {
    const online = process.env.DEPLOYMENT_TARGET === 'cloudflare';
    const value = process.env.APP_BASE_URL || (online ? '' : 'http://localhost:3000');
    const url = normalizeAppUrl(value, online);
    if (!url) throw new Error('APP_BASE_URL باید آدرس معتبر سامانه باشد؛ در محیط آنلاین HTTPS و بدون localhost.');
    return url;
  },
  get sessionTtlHours() {
    return Number(process.env.SESSION_TTL_HOURS || 12);
  },
  get publicRateLimit() {
    return {
      // حداکثر تعداد ثبت نظر از یک IP در پنجرهٔ زمانی
      submitPerHour: Number(process.env.RATE_LIMIT_SUBMIT_PER_HOUR || 30),
      // حداکثر تعداد باز کردن/خواندن فرم از یک IP در پنجرهٔ زمانی
      readPerHour: Number(process.env.RATE_LIMIT_READ_PER_HOUR || 300),
      loginPerHour: Number(process.env.RATE_LIMIT_LOGIN_PER_HOUR || 20),
    };
  },
  /**
   * آیا کوکی نشست فقط روی HTTPS فرستاده شود؟
   * پیش‌فرض از روی پروتکل APP_BASE_URL تعیین می‌شود؛ با COOKIE_SECURE=true|false
   * می‌توان آن را صریحاً تنظیم کرد. (مرورگرها کوکی Secure را روی http:// نمی‌پذیرند.)
   */
  get cookieSecure() {
    const v = (process.env.COOKIE_SECURE || '').trim().toLowerCase();
    if (v === 'true') return true;
    if (v === 'false') return false;
    return (process.env.APP_BASE_URL || '').trim().toLowerCase().startsWith('https://');
  },
  get isProduction() {
    return process.env.NODE_ENV === 'production';
  },
  get isCloudDeployment() {
    return process.env.DEPLOYMENT_TARGET === 'cloudflare';
  },
};
