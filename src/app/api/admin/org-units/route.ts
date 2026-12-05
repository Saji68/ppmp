import { asc } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { orgUnits } from '@/db/schema';
import { audit } from '@/lib/audit';
import { ApiError, clientIp, handler, ok, parseBody, requireApiUser, requireApiWriter } from '@/lib/api';

/** خطای یکتایی دیتابیس (کد ۲۳۵۰۵ پستگرس) را تشخیص می‌دهد */
function isUniqueViolation(e: unknown, constraint?: string): boolean {
  const err = e as { code?: string; constraint?: string } | null | undefined;
  if (!err || err.code !== '23505') return false;
  return constraint ? err.constraint === constraint : true;
}

const createSchema = z.object({
  name: z.string().trim().min(1, 'نام واحد سازمانی لازم است.').max(200),
  parentId: z.string().uuid().optional().nullable(),
});

export const GET = handler(async (req) => {
  await requireApiUser(req);
  const rows = await getDb().select().from(orgUnits).orderBy(asc(orgUnits.name));
  return ok({ orgUnits: rows });
});

export const POST = handler(async (req) => {
  const user = await requireApiWriter(req);
  const body = await parseBody(req, createSchema);

  let created;
  try {
    [created] = await getDb()
      .insert(orgUnits)
      .values({ name: body.name, parentId: body.parentId || null })
      .returning();
  } catch (e) {
    if (isUniqueViolation(e, 'org_units_name_key')) {
      throw new ApiError('این واحد سازمانی از قبل وجود دارد.', 409, 'DUPLICATE_NAME');
    }
    throw e;
  }

  await audit({
    actorId: user.id,
    action: 'ORG_UNIT_CREATE',
    entity: 'OrgUnit',
    entityId: created.id,
    meta: { name: created.name },
    ip: clientIp(req),
  });

  return ok({ orgUnit: created });
});
