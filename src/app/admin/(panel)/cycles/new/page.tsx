import { desc } from 'drizzle-orm';
import { getDb } from '@/db';
import { evaluationCycles } from '@/db/schema';
import CycleForm from '@/components/admin/cycles/CycleForm';

export const dynamic = 'force-dynamic';

/** ایجاد دورهٔ تازه، با امکان انتخاب یک دورهٔ قبلی برای کپی (پیش‌پرشده از ?cloneFrom=) */
export default async function NewCyclePage({
  searchParams,
}: {
  searchParams: Promise<{ cloneFrom?: string }>;
}) {
  const { cloneFrom } = await searchParams;
  const cycles = await getDb()
    .select({ id: evaluationCycles.id, title: evaluationCycles.title, code: evaluationCycles.code })
    .from(evaluationCycles)
    .orderBy(desc(evaluationCycles.startDate));

  return (
    <div className="content">
      <div className="pagehead">
        <div>
          <h1>ایجاد دورهٔ ارزیابی</h1>
          <p className="sub">
            اطلاعات پایهٔ دوره را وارد کنید؛ سوال‌های فرم، شرکت‌کنندگان، تخصیص‌ها و لینک‌ها را در مراحل بعد از
            کارگاه دوره تنظیم می‌کنید.
          </p>
        </div>
      </div>
      <CycleForm cycles={cycles} defaultCloneFrom={cloneFrom || null} />
    </div>
  );
}
