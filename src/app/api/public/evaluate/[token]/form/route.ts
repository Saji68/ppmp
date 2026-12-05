import { z } from 'zod';
import { clientIp, handler, ok, parseQuery } from '@/lib/api';
import { env } from '@/lib/env';
import { getFormQuestions } from '@/lib/evaluations';
import { assertMayEvaluate, resolveTokenOrThrow } from '@/lib/publicLink';
import { enforceRateLimit } from '@/lib/ratelimit';

const schema = z.object({
  evaluatorId: z.string().uuid('شناسهٔ ارزیاب معتبر نیست.'),
  targetId: z.string().uuid('شناسهٔ همکار معتبر نیست.'),
});

/** سوال‌های فرم برای یک جفت (ارزیاب، فرد) — پس از بررسی مجوز در سرور */
export const GET = handler(async (req, ctx) => {
  const { token } = await ctx.params;
  await enforceRateLimit(`pub:read:${clientIp(req) ?? 'unknown'}`, env.publicRateLimit.readPerHour, 60);

  const t = await resolveTokenOrThrow(token);
  const { evaluatorId, targetId } = parseQuery(req, schema);
  const asg = await assertMayEvaluate(t, evaluatorId, targetId);

  const questions = await getFormQuestions(t.cycle.id, asg.type);

  return ok({
    assignmentId: asg.id,
    type: asg.type,
    alreadySubmitted: asg.status === 'COMPLETED',
    allowResubmit: t.cycle.allowDuplicate,
    questions: questions.map((q) => ({
      id: q.id,
      text: q.text,
      helpText: q.helpText,
      type: q.type,
      required: q.required,
      minValue: q.minValue,
      maxValue: q.maxValue,
      /* درصد هر گزینه عمداً به کلاینت فرستاده نمی‌شود تا ارزیاب
         «نمرهٔ» گزینه‌ها را نبیند و انتخابش را بر مبنای عدد تنظیم نکند */
      options: q.options.map((o) => ({ id: o.id, label: o.label, level: o.level })),
    })),
  });
});
