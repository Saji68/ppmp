import { inArray } from 'drizzle-orm';
import { getDb } from '@/db';
import { settings } from '@/db/schema';
import { env } from './env';
import { SETTING_DEFAULTS, SETTING_KEYS, type SettingKey } from './settings';
import { normalizeAppUrl } from './appUrl';

/** تنظیمات عمومی ذخیره‌شده در پنل (با مقدار پیش‌فرض برای کلیدهای خالی) */
export async function getAppSettings(): Promise<Record<SettingKey, string>> {
  const out: Record<SettingKey, string> = { ...SETTING_DEFAULTS };
  try {
    const rows = await getDb()
      .select()
      .from(settings)
      .where(inArray(settings.key, [...SETTING_KEYS]));
    rows.forEach((r) => {
      if (typeof r.value === 'string') out[r.key as SettingKey] = r.value;
    });
  } catch {
    /* اگر جدول در دسترس نبود، پیش‌فرض‌ها کافی‌اند */
  }
  return out;
}

/**
 * آدرس پایهٔ لینک‌های ارزیابی.
 * اگر در «تنظیمات» پنل آدرسی ثبت شده باشد همان استفاده می‌شود،
 * وگرنه مقدار APP_BASE_URL از فایل .env.
 */
export async function linkBaseUrl(): Promise<string> {
  const s = await getAppSettings();
  // آدرس محلیِ باقی‌مانده از نسخهٔ قبلی نباید لینک آنلاین را خراب کند.
  return normalizeAppUrl(s.baseUrl || '', env.isCloudDeployment) || env.baseUrl;
}
