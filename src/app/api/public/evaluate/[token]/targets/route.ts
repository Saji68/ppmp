import { z } from 'zod';
import { ApiError, clientIp, handler, ok, parseQuery } from '@/lib/api';
import { env } from '@/lib/env';
import { assertIsEvaluatorOfCycle, listTargets, resolveTokenOrThrow } from '@/lib/publicLink';
import { enforceRateLimit } from '@/lib/ratelimit';

const schema = z.object({ evaluatorId: z.string().uuid('شناسهٔ ارزیاب معتبر نیست.') });

/** فهرست افرادی که ارزیاب انتخاب‌شده باید دربارهٔ آن‌ها نظر بدهد */
export const GET = handler(async (req, ctx) => {
  const { token } = await ctx.params;
  await enforceRateLimit(`pub:read:${clientIp(req) ?? 'unknown'}`, env.publicRateLimit.readPerHour, 60);

  const t = await resolveTokenOrThrow(token);
  const { evaluatorId } = parseQuery(req, schema);

  /* لینک اختصاصی: هویت ارزیاب از توکن می‌آید و قابل تعویض نیست */
  if (t.evaluator && t.evaluator.id !== evaluatorId) {
    throw new ApiError('این لینک متعلق به ارزیاب دیگری است.', 403, 'EVALUATOR_MISMATCH');
  }
  await assertIsEvaluatorOfCycle(t.cycle.id, evaluatorId);

  const targets = await listTargets(t.cycle.id, evaluatorId);
  return ok({
    targets: t.kind === 'ASSIGNMENT' ? targets.filter((x) => x.target.id === t.target?.id) : targets,
  });
});
