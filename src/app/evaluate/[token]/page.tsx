import type { Metadata } from 'next';
import ThemeToggle from '@/components/ThemeToggle';
import { getAppSettings } from '@/lib/appSettings';
import { SETTING_DEFAULTS } from '@/lib/settings';
import { jDate } from '@/lib/format';
import {
  REJECT_MESSAGE,
  listEvaluators,
  listTargets,
  resolveToken,
  type PersonBrief,
  type TargetItem,
} from '@/lib/publicLink';
import EvaluateFlow from './EvaluateFlow';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'ثبت نظر — تجربه همکاری',
  robots: { index: false, follow: false },
};

function Shell({ subtitle, children }: { subtitle: string; children: React.ReactNode }) {
  return (
    <div className="pub">
      <header className="pub-top">
        <div className="in">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/mark.png" alt="کارگزاری مفید" />
          <div style={{ flex: 1, minWidth: 0 }}>
            <h1 className="display">ثبت تجربه همکاری</h1>
            <p>{subtitle}</p>
          </div>
          <ThemeToggle />
        </div>
      </header>
      <main className="pub-body">{children}</main>
      <footer className="app">
        نظر شما فقط در اختیار مدیر سامانه قرار می‌گیرد و برای سایر همکاران نمایش داده نمی‌شود.
      </footer>
    </div>
  );
}

export default async function EvaluatePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const res = await resolveToken(token);

  if (!res.ok) {
    const msg = REJECT_MESSAGE[res.reason];
    return (
      <Shell subtitle={res.cycleTitle ?? 'سامانه ارزیابی عملکرد'}>
        <div className="pub-card">
          <h2 className="display">{msg.title}</h2>
          <p className="lead">{msg.text}</p>
          {res.deadline ? (
            <div className="notice plain" style={{ marginTop: 0 }}>
              مهلت این دوره: {jDate(res.deadline)}
            </div>
          ) : null}
        </div>
      </Shell>
    );
  }

  const { ctx } = res;
  const appSettings = await getAppSettings();
  const finishMessage =
    appSettings.finishMessage.trim() && appSettings.finishMessage.trim() !== SETTING_DEFAULTS.finishMessage
      ? appSettings.finishMessage.trim()
      : null;
  let evaluators: PersonBrief[] | null = null;
  let targets: TargetItem[] | null = null;

  if (ctx.kind === 'PUBLIC') {
    evaluators = await listEvaluators(ctx.cycle.id);
  } else if (ctx.evaluator) {
    targets = await listTargets(ctx.cycle.id, ctx.evaluator.id);
    if (ctx.kind === 'ASSIGNMENT' && ctx.target) {
      targets = targets.filter((t) => t.target.id === ctx.target!.id);
    }
  }

  return (
    <Shell subtitle={ctx.cycle.title}>
      <EvaluateFlow
        token={ctx.token}
        kind={ctx.kind}
        cycle={{
          title: ctx.cycle.title,
          description: ctx.cycle.description,
          anonymous: ctx.cycle.anonymity === 'ANONYMOUS',
          deadline: ctx.cycle.deadline ? jDate(ctx.cycle.deadline) : null,
        }}
        evaluator={ctx.evaluator}
        evaluators={evaluators}
        initialTargets={targets}
        finishMessage={finishMessage}
      />
    </Shell>
  );
}
