import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { relationships } from '@/db/schema';
import { audit } from '@/lib/audit';
import { ApiError, clientIp, handler, ok, parseBody, requireApiWriter } from '@/lib/api';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RELATION_TYPES = ['MANAGER', 'STAKEHOLDER', 'PEER', 'SELF', 'OTHER'] as const;

/** خطای یکتایی دیتابیس (کد ۲۳۵۰۵ پستگرس) را تشخیص می‌دهد */
function isUniqueViolation(e: unknown, constraint?: string): boolean {
  const err = e as { code?: string; constraint?: string } | null | undefined;
  if (!err || err.code !== '23505') return false;
  return constraint ? err.constraint === constraint : true;
}

const patchSchema = z.object({
  evaluatorId: z.string().uuid().optional(),
  targetId: z.string().uuid().optional(),
  type: z.enum(RELATION_TYPES).optional(),
  active: z.boolean().optional(),
  note: z.string().trim().max(500).optional().nullable(),
});

export const PATCH = handler(async (req, { params }) => {
  const user = await requireApiWriter(req);
  const { id } = await params;
  if (!UUID_RE.test(id)) throw new ApiError('رابطه پیدا نشد.', 404);

  const body = await parseBody(req, patchSchema);

  const [existing] = await getDb().select().from(relationships).where(eq(relationships.id, id));
  if (!existing) throw new ApiError('رابطه پیدا نشد.', 404);

  const nextEvaluator = body.evaluatorId ?? existing.evaluatorId;
  const nextTarget = body.targetId ?? existing.targetId;
  const nextType = body.type ?? existing.type;
  if (nextEvaluator === nextTarget && nextType !== 'SELF') {
    throw new ApiError('رابطهٔ فرد با خودش فقط برای «خودارزیابی» مجاز است.', 422);
  }

  const patch: Partial<typeof relationships.$inferInsert> = { updatedAt: new Date() };
  if (body.evaluatorId !== undefined) patch.evaluatorId = body.evaluatorId;
  if (body.targetId !== undefined) patch.targetId = body.targetId;
  if (body.type !== undefined) patch.type = body.type;
  if (body.active !== undefined) patch.active = body.active;
  if (body.note !== undefined) patch.note = body.note?.trim() || null;

  let updated;
  try {
    [updated] = await getDb().update(relationships).set(patch).where(eq(relationships.id, id)).returning();
  } catch (e) {
    if (isUniqueViolation(e, 'relationships_unique')) {
      throw new ApiError('این رابطه پیش از این ثبت شده است.', 409, 'DUPLICATE_RELATION');
    }
    throw e;
  }

  await audit({ actorId: user.id, action: 'RELATIONSHIP_UPDATE', entity: 'Relationship', entityId: id, ip: clientIp(req) });
  return ok({ relationship: updated });
});

export const DELETE = handler(async (req, { params }) => {
  const user = await requireApiWriter(req);
  const { id } = await params;
  if (!UUID_RE.test(id)) throw new ApiError('رابطه پیدا نشد.', 404);

  const [existing] = await getDb().select().from(relationships).where(eq(relationships.id, id));
  if (!existing) throw new ApiError('رابطه پیدا نشد.', 404);

  await getDb().delete(relationships).where(eq(relationships.id, id));

  await audit({
    actorId: user.id,
    action: 'RELATIONSHIP_DELETE',
    entity: 'Relationship',
    entityId: id,
    meta: { evaluatorId: existing.evaluatorId, targetId: existing.targetId, type: existing.type },
    ip: clientIp(req),
  });

  return ok({ deleted: true });
});
