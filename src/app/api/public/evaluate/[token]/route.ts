import { clientIp, handler, ok } from '@/lib/api';
import { env } from '@/lib/env';
import { listEvaluators, listTargets, resolveTokenOrThrow } from '@/lib/publicLink';
import { enforceRateLimit } from '@/lib/ratelimit';

/**
 * دادهٔ اولیهٔ فرم عمومی.
 * فقط چیزی برمی‌گردد که همین ارزیاب برای پر کردن فرم خودش لازم دارد؛
 * هیچ نمره، متن نظر یا آمار دیگری در این پاسخ نیست.
 */
export const GET = handler(async (req, ctx) => {
  const { token } = await ctx.params;
  await enforceRateLimit(`pub:read:${clientIp(req) ?? 'unknown'}`, env.publicRateLimit.readPerHour, 60);

  const t = await resolveTokenOrThrow(token);

  const cycle = {
    id: t.cycle.id,
    title: t.cycle.title,
    description: t.cycle.description,
    anonymous: t.cycle.anonymity === 'ANONYMOUS',
    deadline: t.cycle.deadline,
  };

  if (t.kind === 'PUBLIC') {
    return ok({
      kind: t.kind,
      cycle,
      evaluator: null,
      target: null,
      evaluators: await listEvaluators(t.cycle.id),
      targets: null,
    });
  }

  const evaluator = t.evaluator!;
  const targets = await listTargets(t.cycle.id, evaluator.id);

  return ok({
    kind: t.kind,
    cycle,
    evaluator,
    target: t.target,
    evaluators: null,
    targets: t.kind === 'ASSIGNMENT' ? targets.filter((x) => x.target.id === t.target?.id) : targets,
  });
});
