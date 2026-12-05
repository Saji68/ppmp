import { getDb } from '@/db';
import { auditLogs } from '@/db/schema';

/** ثبت رویداد در گزارش حسابرسی — هرگز نباید مسیر اصلی را بشکند */
export async function audit(entry: {
  actorId?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  meta?: Record<string, unknown>;
  ip?: string | null;
}) {
  try {
    await getDb().insert(auditLogs).values({
      actorId: entry.actorId ?? null,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId ?? null,
      meta: entry.meta ?? null,
      ip: entry.ip ?? null,
    });
  } catch (e) {
    console.error('[audit]', e);
  }
}
