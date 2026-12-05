import { sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/** فقط وضعیت دسترس‌پذیری؛ نشانی و خطای دیتابیس افشا نمی‌شود. */
export async function GET() {
  try {
    await getDb().execute(sql`select 1`);
    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
