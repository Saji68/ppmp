import { and, eq, lt, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { rateLimitHits } from '@/db/schema';
import { ApiError } from './api';

/**
 * محدودسازی نرخ درخواست برای مسیرهای عمومی.
 * شمارنده در دیتابیس نگه داشته می‌شود تا با ری‌استارت یا چند نمونهٔ اپ هم کار کند.
 */
export async function rateLimit(
  key: string,
  max: number,
  windowMinutes = 60,
): Promise<{ allowed: boolean; remaining: number }> {
  const now = Date.now();
  const size = windowMinutes * 60_000;
  const windowStart = new Date(Math.floor(now / size) * size);

  const [row] = await getDb()
    .insert(rateLimitHits)
    .values({ key, windowStart, count: 1 })
    .onConflictDoUpdate({
      target: [rateLimitHits.key, rateLimitHits.windowStart],
      set: { count: sql`${rateLimitHits.count} + 1` },
    })
    .returning({ count: rateLimitHits.count });

  // پاک‌سازی تنبل پنجره‌های قدیمی
  if (Math.random() < 0.02) {
    await getDb()
      .delete(rateLimitHits)
      .where(lt(rateLimitHits.windowStart, new Date(now - 6 * size)))
      .catch(() => {});
  }

  const count = row?.count ?? 1;
  return { allowed: count <= max, remaining: Math.max(0, max - count) };
}

export async function enforceRateLimit(key: string, max: number, windowMinutes = 60) {
  const { allowed } = await rateLimit(key, max, windowMinutes);
  if (!allowed) {
    throw new ApiError(
      'تعداد درخواست‌ها بیش از حد مجاز است. لطفاً چند دقیقه بعد دوباره تلاش کنید.',
      429,
      'RATE_LIMIT',
    );
  }
}

export async function currentHits(key: string, windowMinutes = 60): Promise<number> {
  const size = windowMinutes * 60_000;
  const windowStart = new Date(Math.floor(Date.now() / size) * size);
  const [row] = await getDb()
    .select({ count: rateLimitHits.count })
    .from(rateLimitHits)
    .where(and(eq(rateLimitHits.key, key), eq(rateLimitHits.windowStart, windowStart)));
  return row?.count ?? 0;
}
