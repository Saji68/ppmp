import { z } from 'zod';
import { assertSameOrigin, clientIp, handler, ok, parseBody } from '@/lib/api';
import { audit } from '@/lib/audit';
import { hashIp } from '@/lib/crypto';
import { env } from '@/lib/env';
import { submitEvaluation } from '@/lib/evaluations';
import { assertMayEvaluate, markLinkUsed, resolveTokenOrThrow } from '@/lib/publicLink';
import { enforceRateLimit } from '@/lib/ratelimit';

const schema = z.object({
  evaluatorId: z.string().uuid('شناسهٔ ارزیاب معتبر نیست.'),
  targetId: z.string().uuid('شناسهٔ همکار معتبر نیست.'),
  answers: z
    .array(
      z.object({
        questionId: z.string().uuid(),
        optionId: z.string().uuid().nullish(),
        valueText: z.string().max(4000, 'متن پاسخ بیش از حد مجاز است.').nullish(),
        valueNumber: z.number().finite().nullish(),
      }),
    )
    .max(50, 'تعداد پاسخ‌ها بیش از حد مجاز است.'),
});

/** ثبت یک نظر از فرم عمومی — بدون نیاز به حساب کاربری */
export const POST = handler(async (req, ctx) => {
  assertSameOrigin(req);
  const { token } = await ctx.params;
  const ip = clientIp(req);
  await enforceRateLimit(`pub:submit:${ip ?? 'unknown'}`, env.publicRateLimit.submitPerHour, 60);

  const t = await resolveTokenOrThrow(token);
  const body = await parseBody(req, schema);

  /* مجوز، در سرور — نه در فرانت‌اند */
  const asg = await assertMayEvaluate(t, body.evaluatorId, body.targetId);

  const created = await submitEvaluation({
    cycleId: t.cycle.id,
    assignmentId: asg.id,
    evaluatorId: body.evaluatorId,
    targetId: body.targetId,
    type: asg.type,
    answers: body.answers.map((a) => ({
      questionId: a.questionId,
      optionId: a.optionId ?? null,
      valueText: a.valueText ?? null,
      valueNumber: a.valueNumber ?? null,
    })),
    source: 'FORM',
    ipHash: hashIp(ip, env.sessionSecret),
    userAgent: req.headers.get('user-agent'),
  });

  await markLinkUsed(t);
  await audit({
    action: 'PUBLIC_SUBMIT',
    entity: 'Evaluation',
    entityId: created.id,
    meta: { cycleId: t.cycle.id, tokenKind: t.kind },
    ip,
  });

  /* پاسخ عمداً تهی است: هیچ نمره یا داده‌ای به فرم عمومی برنمی‌گردد */
  return ok({ submitted: true });
});
