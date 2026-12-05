import { z } from 'zod';
import { audit } from '@/lib/audit';
import { assertSameOrigin, clientIp, fail, handler, ok, parseBody } from '@/lib/api';
import { login } from '@/lib/auth';
import { env } from '@/lib/env';
import { enforceRateLimit } from '@/lib/ratelimit';

const schema = z.object({
  username: z.string().min(1, 'نام کاربری لازم است.').max(120),
  password: z.string().min(1, 'رمز عبور لازم است.').max(300),
});

export const POST = handler(async (req) => {
  assertSameOrigin(req);
  const ip = clientIp(req);
  await enforceRateLimit(`login:${ip ?? 'unknown'}`, env.publicRateLimit.loginPerHour, 60);

  const body = await parseBody(req, schema);
  const result = await login(body.username, body.password, {
    ip,
    userAgent: req.headers.get('user-agent'),
  });

  if (!result.ok) {
    await audit({ action: 'LOGIN_FAILED', entity: 'AdminUser', meta: { username: body.username }, ip });
    return fail(result.error, 401);
  }

  await audit({ actorId: result.user.id, action: 'LOGIN', entity: 'AdminUser', entityId: result.user.id, ip });
  return ok({ user: result.user });
});
