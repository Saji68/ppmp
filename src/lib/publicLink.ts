/* ============================================================================
 *  حل توکن لینک ارزیابی و کنترل دسترسی فرم عمومی
 *
 *  سه نوع توکن روی یک آدرس (`/evaluate/<token>`) کار می‌کنند:
 *    1) لینک عمومی دوره   → دوره مشخص است، ارزیاب را خود کاربر انتخاب می‌کند
 *    2) لینک اختصاصی ارزیاب → دوره و ارزیاب هر دو از توکن خوانده می‌شوند
 *    3) توکن یک تخصیص مشخص → دوره، ارزیاب و فرد هدف، هر سه معلوم‌اند
 *
 *  همهٔ کنترل‌های دسترسی اینجا و در سمت سرور انجام می‌شود؛ هیچ‌چیز در فرانت‌اند
 *  قابل اعتماد نیست.
 * ==========================================================================*/

import { and, asc, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import {
  employees,
  evaluationAssignments,
  evaluationCycles,
  evaluationLinks,
  orgUnits,
  type AssignmentStatusValue,
  type RelationTypeValue,
} from '@/db/schema';
import { ApiError } from './api';

export type TokenKind = 'PUBLIC' | 'PERSONAL' | 'ASSIGNMENT';

export type RejectReason =
  | 'NOT_FOUND'
  | 'CYCLE_DRAFT'
  | 'CYCLE_CLOSED'
  | 'LINK_INACTIVE'
  | 'LINK_EXPIRED'
  | 'LINK_EXHAUSTED'
  | 'DEADLINE_PASSED';

export interface PersonBrief {
  id: string;
  name: string;
  position: string | null;
  orgUnit: string | null;
}

export interface TokenContext {
  kind: TokenKind;
  token: string;
  cycle: typeof evaluationCycles.$inferSelect;
  /** برای لینک عمومی خالی است */
  evaluator: PersonBrief | null;
  /** فقط برای توکن یک تخصیص مشخص */
  target: PersonBrief | null;
  linkId: string | null;
  assignmentId: string | null;
}

export type ResolveResult =
  | { ok: true; ctx: TokenContext }
  | { ok: false; reason: RejectReason; cycleTitle?: string; deadline?: Date | null };

/** پیام فارسی هر دلیل رد شدن لینک */
export const REJECT_MESSAGE: Record<RejectReason, { title: string; text: string }> = {
  NOT_FOUND: {
    title: 'این لینک معتبر نیست',
    text: 'آدرسی که باز کرده‌اید در سامانه شناخته نشد. احتمالاً لینک ناقص کپی شده است؛ لطفاً کل آدرس را از ایمیل دعوت کپی کنید یا با مدیر سامانه تماس بگیرید.',
  },
  CYCLE_DRAFT: {
    title: 'این دوره هنوز باز نشده است',
    text: 'دورهٔ ارزیابی مربوط به این لینک هنوز در وضعیت پیش‌نویس است. به‌محض باز شدن دوره، همین لینک کار خواهد کرد.',
  },
  CYCLE_CLOSED: {
    title: 'مهلت این دوره به پایان رسیده است',
    text: 'دورهٔ ارزیابی مربوط به این لینک بسته شده و امکان ثبت نظر تازه وجود ندارد. اگر نظری جامانده، با مدیر سامانه هماهنگ کنید.',
  },
  LINK_INACTIVE: {
    title: 'این لینک غیرفعال شده است',
    text: 'مدیر سامانه این لینک را غیرفعال کرده است. برای دریافت لینک تازه با او تماس بگیرید.',
  },
  LINK_EXPIRED: {
    title: 'مهلت این لینک گذشته است',
    text: 'تاریخ اعتبار این لینک به پایان رسیده است. برای دریافت لینک تازه با مدیر سامانه تماس بگیرید.',
  },
  LINK_EXHAUSTED: {
    title: 'ظرفیت این لینک تکمیل شده است',
    text: 'این لینک به حداکثر دفعات استفادهٔ تعیین‌شده رسیده است. برای ادامه با مدیر سامانه تماس بگیرید.',
  },
  DEADLINE_PASSED: {
    title: 'مهلت ثبت نظر گذشته است',
    text: 'مهلت تعیین‌شده برای این دوره تمام شده و فرم بسته است. اگر هنوز باید نظر بدهید، با مدیر سامانه هماهنگ کنید.',
  },
};

const brief = (row: {
  id: string;
  fullName: string;
  position: string | null;
  orgUnit: string | null;
}): PersonBrief => ({
  id: row.id,
  name: row.fullName,
  position: row.position,
  orgUnit: row.orgUnit,
});

async function personById(id: string): Promise<PersonBrief | null> {
  const [row] = await getDb()
    .select({
      id: employees.id,
      fullName: employees.fullName,
      position: employees.position,
      orgUnit: orgUnits.name,
    })
    .from(employees)
    .leftJoin(orgUnits, eq(orgUnits.id, employees.orgUnitId))
    .where(eq(employees.id, id));
  return row ? brief(row) : null;
}

function cycleGate(
  cycle: typeof evaluationCycles.$inferSelect,
): { reason: RejectReason } | null {
  if (cycle.status === 'DRAFT') return { reason: 'CYCLE_DRAFT' };
  if (cycle.status === 'CLOSED') return { reason: 'CYCLE_CLOSED' };
  if (cycle.deadline && cycle.deadline.getTime() < Date.now()) {
    return { reason: 'DEADLINE_PASSED' };
  }
  return null;
}

/** توکن را به زمینهٔ کامل تبدیل می‌کند یا دلیل رد شدن را برمی‌گرداند */
export async function resolveToken(token: string): Promise<ResolveResult> {
  const clean = String(token || '').trim();
  if (!clean || clean.length > 120) return { ok: false, reason: 'NOT_FOUND' };

  /* ۱ و ۲ — لینک دوره (عمومی یا اختصاصی) */
  const [link] = await getDb().select().from(evaluationLinks).where(eq(evaluationLinks.token, clean));
  if (link) {
    const [cycle] = await getDb()
      .select()
      .from(evaluationCycles)
      .where(eq(evaluationCycles.id, link.cycleId));
    if (!cycle) return { ok: false, reason: 'NOT_FOUND' };

    if (!link.active) return { ok: false, reason: 'LINK_INACTIVE', cycleTitle: cycle.title };
    if (link.expiresAt && link.expiresAt.getTime() < Date.now())
      return { ok: false, reason: 'LINK_EXPIRED', cycleTitle: cycle.title };
    if (link.maxUses !== null && link.usedCount >= link.maxUses)
      return { ok: false, reason: 'LINK_EXHAUSTED', cycleTitle: cycle.title };

    const gate = cycleGate(cycle);
    if (gate) return { ok: false, reason: gate.reason, cycleTitle: cycle.title, deadline: cycle.deadline };

    if (link.type === 'PUBLIC' && !cycle.publicLinkEnabled) {
      return { ok: false, reason: 'LINK_INACTIVE', cycleTitle: cycle.title };
    }

    const evaluator = link.evaluatorId ? await personById(link.evaluatorId) : null;
    if (link.type === 'PERSONAL' && !evaluator) {
      return { ok: false, reason: 'LINK_INACTIVE', cycleTitle: cycle.title };
    }

    return {
      ok: true,
      ctx: {
        kind: link.type,
        token: clean,
        cycle,
        evaluator,
        target: null,
        linkId: link.id,
        assignmentId: null,
      },
    };
  }

  /* ۳ — توکن یک تخصیص مشخص */
  const [asg] = await getDb()
    .select()
    .from(evaluationAssignments)
    .where(eq(evaluationAssignments.token, clean));
  if (!asg) return { ok: false, reason: 'NOT_FOUND' };

  const [cycle] = await getDb()
    .select()
    .from(evaluationCycles)
    .where(eq(evaluationCycles.id, asg.cycleId));
  if (!cycle) return { ok: false, reason: 'NOT_FOUND' };

  const gate = cycleGate(cycle);
  if (gate) return { ok: false, reason: gate.reason, cycleTitle: cycle.title, deadline: cycle.deadline };

  const evaluator = await personById(asg.evaluatorId);
  const target = await personById(asg.targetId);
  if (!evaluator || !target) return { ok: false, reason: 'NOT_FOUND' };

  return {
    ok: true,
    ctx: {
      kind: 'ASSIGNMENT',
      token: clean,
      cycle,
      evaluator,
      target,
      linkId: null,
      assignmentId: asg.id,
    },
  };
}

/** همان resolveToken، ولی در APIها که باید خطا پرتاب شود */
export async function resolveTokenOrThrow(token: string): Promise<TokenContext> {
  const res = await resolveToken(token);
  if (!res.ok) {
    const msg = REJECT_MESSAGE[res.reason];
    throw new ApiError(msg.text, res.reason === 'NOT_FOUND' ? 404 : 403, res.reason);
  }
  return res.ctx;
}

/* ------------------------------------------------------- فهرست‌ها --------- */

/** فقط کسانی که واقعاً در این دوره تخصیص ارزیابی دارند — نه همهٔ کارکنان */
export async function listEvaluators(cycleId: string): Promise<PersonBrief[]> {
  const rows = await getDb()
    .selectDistinct({
      id: employees.id,
      fullName: employees.fullName,
      position: employees.position,
      orgUnit: orgUnits.name,
    })
    .from(evaluationAssignments)
    .innerJoin(employees, eq(employees.id, evaluationAssignments.evaluatorId))
    .leftJoin(orgUnits, eq(orgUnits.id, employees.orgUnitId))
    .where(eq(evaluationAssignments.cycleId, cycleId))
    .orderBy(asc(employees.fullName));
  return rows.map(brief);
}

export interface TargetItem {
  assignmentId: string;
  target: PersonBrief;
  type: RelationTypeValue;
  status: AssignmentStatusValue;
  completedAt: Date | null;
}

/** افرادی که این ارزیاب در این دوره باید دربارهٔ آن‌ها نظر بدهد */
export async function listTargets(cycleId: string, evaluatorId: string): Promise<TargetItem[]> {
  const rows = await getDb()
    .select({
      assignmentId: evaluationAssignments.id,
      type: evaluationAssignments.type,
      status: evaluationAssignments.status,
      completedAt: evaluationAssignments.completedAt,
      id: employees.id,
      fullName: employees.fullName,
      position: employees.position,
      orgUnit: orgUnits.name,
    })
    .from(evaluationAssignments)
    .innerJoin(employees, eq(employees.id, evaluationAssignments.targetId))
    .leftJoin(orgUnits, eq(orgUnits.id, employees.orgUnitId))
    .where(
      and(
        eq(evaluationAssignments.cycleId, cycleId),
        eq(evaluationAssignments.evaluatorId, evaluatorId),
      ),
    )
    .orderBy(asc(employees.fullName));

  return rows.map((r) => ({
    assignmentId: r.assignmentId,
    type: r.type,
    status: r.status,
    completedAt: r.completedAt,
    target: brief(r),
  }));
}

/* --------------------------------------------------- کنترل دسترسی -------- */

/**
 * بررسی می‌کند که این ارزیاب واقعاً مجاز به ارزیابی این فرد در این دوره باشد.
 * هیچ مسیری در فرم عمومی نباید بدون این بررسی داده برگرداند یا داده بپذیرد.
 */
export async function assertMayEvaluate(
  ctx: TokenContext,
  evaluatorId: string,
  targetId: string,
) {
  /* توکن اختصاصی: هویت ارزیاب از خود توکن می‌آید و قابل جایگزینی نیست */
  if (ctx.evaluator && ctx.evaluator.id !== evaluatorId) {
    throw new ApiError('این لینک متعلق به ارزیاب دیگری است.', 403, 'EVALUATOR_MISMATCH');
  }
  if (ctx.kind === 'ASSIGNMENT' && ctx.target && ctx.target.id !== targetId) {
    throw new ApiError('این لینک فقط برای ارزیابی یک همکار مشخص ساخته شده است.', 403, 'TARGET_MISMATCH');
  }

  const [asg] = await getDb()
    .select()
    .from(evaluationAssignments)
    .where(
      and(
        eq(evaluationAssignments.cycleId, ctx.cycle.id),
        eq(evaluationAssignments.evaluatorId, evaluatorId),
        eq(evaluationAssignments.targetId, targetId),
      ),
    );

  if (!asg) {
    throw new ApiError(
      'شما در این دوره برای ارزیابی این همکار تعیین نشده‌اید.',
      403,
      'NOT_ASSIGNED',
    );
  }
  if (asg.status === 'EXEMPT') {
    throw new ApiError('این ارزیابی معاف اعلام شده و نیازی به ثبت نظر نیست.', 403, 'EXEMPT');
  }
  return asg;
}

/** برای لینک عمومی: ارزیاب انتخاب‌شده باید واقعاً ارزیابِ این دوره باشد */
export async function assertIsEvaluatorOfCycle(cycleId: string, evaluatorId: string) {
  const [row] = await getDb()
    .select({ id: evaluationAssignments.id })
    .from(evaluationAssignments)
    .where(
      and(
        eq(evaluationAssignments.cycleId, cycleId),
        eq(evaluationAssignments.evaluatorId, evaluatorId),
      ),
    )
    .limit(1);
  if (!row) {
    throw new ApiError('برای شما در این دوره ارزیابی‌ای تعیین نشده است.', 403, 'NOT_EVALUATOR');
  }
}

/** شمارندهٔ استفادهٔ لینک پس از ثبت موفق */
export async function markLinkUsed(ctx: TokenContext) {
  if (!ctx.linkId) return;
  const [row] = await getDb()
    .select({ usedCount: evaluationLinks.usedCount })
    .from(evaluationLinks)
    .where(eq(evaluationLinks.id, ctx.linkId));
  if (!row) return;
  await getDb()
    .update(evaluationLinks)
    .set({ usedCount: row.usedCount + 1, lastUsedAt: new Date() })
    .where(eq(evaluationLinks.id, ctx.linkId));
}
