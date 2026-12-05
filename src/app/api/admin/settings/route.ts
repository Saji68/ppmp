import { z } from 'zod';
import { getDb } from '@/db';
import { settings } from '@/db/schema';
import { audit } from '@/lib/audit';
import { clientIp, handler, ok, parseBody, requireApiUser, requireApiWriter } from '@/lib/api';
import { SETTING_DEFAULTS, SETTING_KEYS, type SettingKey } from '@/lib/settings';
import { normalizeAppUrl } from '@/lib/appUrl';
import { env } from '@/lib/env';


export const GET = handler(async (req) => {
  await requireApiUser(req);
  const rows = await getDb().select().from(settings);
  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  const result: Record<SettingKey, string> = { ...SETTING_DEFAULTS };
  for (const key of SETTING_KEYS) {
    const v = byKey.get(key);
    if (typeof v === 'string') result[key] = v;
  }
  return ok(result);
});

const putSchema = z
  .object({
    orgName: z.string().trim().max(200).optional(),
    baseUrl: z.string().trim().max(300)
      .refine((v) => !v || !!normalizeAppUrl(v, env.isCloudDeployment),
        'آدرس پایه باید آدرس کامل سامانه و بدون مسیر باشد؛ در نسخهٔ آنلاین HTTPS و بدون localhost.')
      .optional(),
    finishMessage: z.string().trim().max(2000).optional(),
  })
  .strict();

export const PUT = handler(async (req) => {
  const user = await requireApiWriter(req);
  const body = await parseBody(req, putSchema);

  const entries = (Object.entries(body) as [SettingKey, string | undefined][]).filter(
    (e): e is [SettingKey, string] => e[1] !== undefined,
  );
  for (const [key, value] of entries) {
    await getDb()
      .insert(settings)
      .values({ key, value, updatedAt: new Date() })
      .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
  }

  await audit({
    actorId: user.id,
    action: 'SETTINGS_UPDATE',
    entity: 'Settings',
    meta: { fields: entries.map(([k]) => k) },
    ip: clientIp(req),
  });

  return ok({ updated: entries.map(([k]) => k) });
});
