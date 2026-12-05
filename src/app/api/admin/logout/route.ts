import { NextResponse } from 'next/server';
import { assertSameOrigin, handler } from '@/lib/api';
import { getSessionUser, logout } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { env } from '@/lib/env';

export const POST = handler(async (req) => {
  assertSameOrigin(req);
  const user = await getSessionUser();
  await logout();
  if (user) await audit({ actorId: user.id, action: 'LOGOUT', entity: 'AdminUser', entityId: user.id });
  return NextResponse.redirect(new URL('/admin/login', env.baseUrl), { status: 303 });
});
