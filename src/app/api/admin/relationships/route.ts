import { and, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { getDb } from '@/db';
import { employees, orgUnits, relationships } from '@/db/schema';
import { audit } from '@/lib/audit';
import { ApiError, clientIp, handler, ok, parseBody, parseQuery, requireApiUser, requireApiWriter } from '@/lib/api';
import { enDigits, normText } from '@/lib/analytics/text';

const RELATION_TYPES = ['MANAGER', 'STAKEHOLDER', 'PEER', 'SELF', 'OTHER'] as const;

/** خطای یکتایی دیتابیس (کد ۲۳۵۰۵ پستگرس) را تشخیص می‌دهد */
function isUniqueViolation(e: unknown, constraint?: string): boolean {
  const err = e as { code?: string; constraint?: string } | null | undefined;
  if (!err || err.code !== '23505') return false;
  return constraint ? err.constraint === constraint : true;
}

const listQuerySchema = z.object({
  type: z.enum(RELATION_TYPES).optional(),
  evaluatorId: z.string().uuid().optional(),
  targetId: z.string().uuid().optional(),
  orgUnitId: z.string().uuid().optional(),
  q: z.string().trim().max(200).optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
});

export const GET = handler(async (req) => {
  await requireApiUser(req);
  const query = parseQuery(req, listQuerySchema);
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 25;

  const evaluator = alias(employees, 'rel_list_evaluator');
  const target = alias(employees, 'rel_list_target');
  const targetUnit = alias(orgUnits, 'rel_list_target_unit');

  const conditions: SQL[] = [];
  if (query.type) conditions.push(eq(relationships.type, query.type));
  if (query.evaluatorId) conditions.push(eq(relationships.evaluatorId, query.evaluatorId));
  if (query.targetId) conditions.push(eq(relationships.targetId, query.targetId));
  if (query.orgUnitId) conditions.push(eq(target.orgUnitId, query.orgUnitId));
  if (query.q) {
    const nq = normText(query.q);
    const cq = enDigits(query.q).trim();
    const ors: SQL[] = [];
    if (nq) {
      ors.push(ilike(evaluator.normalizedName, `%${nq}%`));
      ors.push(ilike(target.normalizedName, `%${nq}%`));
    }
    if (cq) {
      ors.push(ilike(evaluator.personnelCode, `%${cq}%`));
      ors.push(ilike(target.personnelCode, `%${cq}%`));
    }
    const combined = or(...ors);
    if (combined) conditions.push(combined);
  }
  const where = conditions.length ? and(...conditions) : undefined;

  const [{ total }] = await getDb()
    .select({ total: sql<number>`count(*)::int` })
    .from(relationships)
    .innerJoin(evaluator, eq(evaluator.id, relationships.evaluatorId))
    .innerJoin(target, eq(target.id, relationships.targetId))
    .where(where);

  const rows = await getDb()
    .select({
      id: relationships.id,
      type: relationships.type,
      active: relationships.active,
      note: relationships.note,
      createdAt: relationships.createdAt,
      evaluatorId: relationships.evaluatorId,
      evaluatorName: evaluator.fullName,
      evaluatorCode: evaluator.personnelCode,
      targetId: relationships.targetId,
      targetName: target.fullName,
      targetCode: target.personnelCode,
      targetUnitName: targetUnit.name,
    })
    .from(relationships)
    .innerJoin(evaluator, eq(evaluator.id, relationships.evaluatorId))
    .innerJoin(target, eq(target.id, relationships.targetId))
    .leftJoin(targetUnit, eq(targetUnit.id, target.orgUnitId))
    .where(where)
    .orderBy(desc(relationships.createdAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  return ok({ relationships: rows, total, page, pageSize });
});

const createSchema = z.object({
  evaluatorId: z.string().uuid('ارزیاب را انتخاب کنید.'),
  targetId: z.string().uuid('فرد ارزیابی‌شونده را انتخاب کنید.'),
  type: z.enum(RELATION_TYPES),
  note: z.string().trim().max(500).optional().nullable(),
});

export const POST = handler(async (req) => {
  const user = await requireApiWriter(req);
  const body = await parseBody(req, createSchema);

  if (body.evaluatorId === body.targetId && body.type !== 'SELF') {
    throw new ApiError('رابطهٔ فرد با خودش فقط برای «خودارزیابی» مجاز است.', 422);
  }

  const [evaluatorRow] = await getDb().select({ id: employees.id }).from(employees).where(eq(employees.id, body.evaluatorId));
  if (!evaluatorRow) throw new ApiError('ارزیاب پیدا نشد.', 404);
  const [targetRow] = await getDb().select({ id: employees.id }).from(employees).where(eq(employees.id, body.targetId));
  if (!targetRow) throw new ApiError('فرد ارزیابی‌شونده پیدا نشد.', 404);

  let created;
  try {
    [created] = await getDb()
      .insert(relationships)
      .values({
        evaluatorId: body.evaluatorId,
        targetId: body.targetId,
        type: body.type,
        note: body.note?.trim() || null,
      })
      .returning();
  } catch (e) {
    if (isUniqueViolation(e, 'relationships_unique')) {
      throw new ApiError('این رابطه پیش از این ثبت شده است.', 409, 'DUPLICATE_RELATION');
    }
    throw e;
  }

  await audit({
    actorId: user.id,
    action: 'RELATIONSHIP_CREATE',
    entity: 'Relationship',
    entityId: created.id,
    meta: { evaluatorId: created.evaluatorId, targetId: created.targetId, type: created.type },
    ip: clientIp(req),
  });

  return ok({ relationship: created });
});
