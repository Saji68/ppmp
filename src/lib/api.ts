import { NextResponse } from 'next/server';
import { ZodError, type ZodSchema } from 'zod';
import { getSessionUser, type SessionUser } from './auth';
import { env } from './env';

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status = 400, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json({ ok: true, data }, init);
}

export function fail(message: string, status = 400, extra?: Record<string, unknown>) {
  return NextResponse.json({ ok: false, error: message, ...extra }, { status });
}

/** پوشش خطای یکسان برای همهٔ Route Handlerها */
export function handler(
  fn: (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>,
) {
  return async (req: Request, ctx: { params: Promise<Record<string, string>> }) => {
    try {
      return await fn(req, ctx);
    } catch (e) {
      if (e instanceof ApiError) return fail(e.message, e.status, e.code ? { code: e.code } : undefined);
      if (e instanceof ZodError) {
        const first = e.issues[0];
        return fail(first?.message || 'دادهٔ ورودی نامعتبر است.', 422, {
          issues: e.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        });
      }
      console.error('[API]', e);
      return fail('خطای غیرمنتظره در سرور. لطفاً دوباره تلاش کنید.', 500);
    }
  };
}

/** اعتبارسنجی بدنهٔ JSON با zod — هیچ ورودی بدون اعتبارسنجی پذیرفته نمی‌شود */
export async function parseBody<T>(req: Request, schema: ZodSchema<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new ApiError('بدنهٔ درخواست JSON معتبر نیست.', 400);
  }
  return schema.parse(raw);
}

export function parseQuery<T>(req: Request, schema: ZodSchema<T>): T {
  const url = new URL(req.url);
  const obj: Record<string, string> = {};
  url.searchParams.forEach((v, k) => {
    obj[k] = v;
  });
  return schema.parse(obj);
}

/* -------------------------------------------------------------- امنیت ---- */

/**
 * دفاع CSRF: درخواست‌های تغییردهنده باید از همان مبدأ بیایند.
 * (کوکی نشست SameSite=Lax است؛ این بررسی لایهٔ دوم است.)
 */
export function assertSameOrigin(req: Request) {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return;
  const origin = req.headers.get('origin');
  if (!origin) return; // درخواست‌های same-origin مرورگر گاهی Origin ندارند
  const allowed = new Set([env.baseUrl, new URL(req.url).origin]);
  if (!allowed.has(origin.replace(/\/+$/, ''))) {
    throw new ApiError('درخواست از مبدأ نامعتبر رد شد.', 403, 'CSRF');
  }
}

export async function requireApiUser(req: Request): Promise<SessionUser> {
  assertSameOrigin(req);
  const user = await getSessionUser();
  if (!user) throw new ApiError('برای این عملیات باید وارد شوید.', 401, 'UNAUTHENTICATED');
  return user;
}

export async function requireApiWriter(req: Request): Promise<SessionUser> {
  const user = await requireApiUser(req);
  if (user.role !== 'ADMIN') throw new ApiError('دسترسی لازم را ندارید.', 403, 'FORBIDDEN');
  return user;
}

export function clientIp(req: Request): string | null {
  const h = req.headers;
  // آدرس معتبر ثبت‌شده توسط Cloudflare بر هدر قابل‌جعل کاربر اولویت دارد.
  const cloudflareIp = h.get('cf-connecting-ip');
  if (cloudflareIp) return cloudflareIp.trim();
  const xff = h.get('x-forwarded-for');
  if (xff) return xff.split(',')[0].trim();
  return h.get('x-real-ip') || null;
}
