import { and, asc, eq, ilike, inArray, notInArray, or, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { employees, orgUnits } from '@/db/schema';
import { audit } from '@/lib/audit';
import { ApiError, clientIp, handler, ok, parseBody, parseQuery, requireApiUser, requireApiWriter } from '@/lib/api';
import { enDigits, normText } from '@/lib/analytics/text';

/** خطای یکتایی دیتابیس (کد ۲۳۵۰۵ پستگرس) را تشخیص می‌دهد */
function isUniqueViolation(e: unknown, constraint?: string): boolean {
  const err = e as { code?: string; constraint?: string } | null | undefined;
  if (!err || err.code !== '23505') return false;
  return constraint ? err.constraint === constraint : true;
}

function splitIds(v: string | undefined): string[] {
  if (!v) return [];
  return v
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

const listQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
  exclude: z.string().trim().optional(),
  ids: z.string().trim().optional(),
  includeInactive: z.enum(['0', '1']).optional(),
});

/**
 * GET برای دو مصرف استفاده می‌شود:
 *  - جست‌وجوی زنده (PersonPicker) با q + limit
 *  - بازخوانی برچسب یک شناسهٔ مشخص با ids (وقتی فقط id داریم و باید نام را نشان دهیم)
 */
export const GET = handler(async (req) => {
  await requireApiUser(req);
  const query = parseQuery(req, listQuerySchema);

  const selectFields = {
    id: employees.id,
    fullName: employees.fullName,
    personnelCode: employees.personnelCode,
    position: employees.position,
    active: employees.active,
    orgUnitId: employees.orgUnitId,
    orgUnitName: orgUnits.name,
  };

  const idList = splitIds(query.ids);
  if (idList.length) {
    const rows = await getDb()
      .select(selectFields)
      .from(employees)
      .leftJoin(orgUnits, eq(orgUnits.id, employees.orgUnitId))
      .where(inArray(employees.id, idList))
      .orderBy(asc(employees.fullName));
    return ok({ employees: rows });
  }

  const limit = query.limit ?? 20;
  const excludeIds = splitIds(query.exclude);
  const conditions: SQL[] = [];

  if (query.includeInactive !== '1') conditions.push(eq(employees.active, true));

  if (query.q) {
    const nq = normText(query.q);
    const cq = enDigits(query.q).trim();
    const ors: SQL[] = [];
    if (nq) ors.push(ilike(employees.normalizedName, `%${nq}%`));
    if (cq) ors.push(ilike(employees.personnelCode, `%${cq}%`));
    const combined = or(...ors);
    if (combined) conditions.push(combined);
  }

  if (excludeIds.length) conditions.push(notInArray(employees.id, excludeIds));

  const rows = await getDb()
    .select(selectFields)
    .from(employees)
    .leftJoin(orgUnits, eq(orgUnits.id, employees.orgUnitId))
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(asc(employees.fullName))
    .limit(limit);

  return ok({ employees: rows });
});

const createSchema = z.object({
  fullName: z.string().trim().min(1, 'نام کامل لازم است.').max(200),
  personnelCode: z.string().trim().max(50).optional().nullable(),
  position: z.string().trim().max(200).optional().nullable(),
  orgUnitId: z.string().uuid().optional().nullable(),
  email: z.string().trim().max(200).email('ایمیل معتبر نیست.').optional().nullable(),
  note: z.string().trim().max(2000).optional().nullable(),
  active: z.boolean().optional(),
});

export const POST = handler(async (req) => {
  const user = await requireApiWriter(req);
  const body = await parseBody(req, createSchema);

  let created;
  try {
    [created] = await getDb()
      .insert(employees)
      .values({
        fullName: body.fullName,
        normalizedName: normText(body.fullName),
        personnelCode: body.personnelCode?.trim() || null,
        position: body.position?.trim() || null,
        orgUnitId: body.orgUnitId || null,
        email: body.email?.trim() || null,
        note: body.note?.trim() || null,
        active: body.active ?? true,
      })
      .returning();
  } catch (e) {
    if (isUniqueViolation(e, 'employees_personnel_code_key')) {
      throw new ApiError('کد پرسنلی تکراری است.', 409, 'DUPLICATE_CODE');
    }
    throw e;
  }

  await audit({
    actorId: user.id,
    action: 'EMPLOYEE_CREATE',
    entity: 'Employee',
    entityId: created.id,
    meta: { fullName: created.fullName, personnelCode: created.personnelCode },
    ip: clientIp(req),
  });

  return ok({ employee: created });
});
