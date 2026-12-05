import Link from 'next/link';
import { listCycles } from '@/lib/analytics/load';
import JiraImportWizard from '@/components/admin/imports/JiraImportWizard';

export const dynamic = 'force-dynamic';

export default async function JiraImportPage() {
  const cycles = await listCycles();
  const options = [...cycles].reverse().map((c) => ({ id: c.id, title: c.title, code: c.code, status: c.status }));

  return (
    <div className="content">
      <div className="pagehead">
        <div>
          <h1>ورود نظرهای قدیمی از Jira</h1>
          <p className="muted small">دوره را انتخاب و فایل HTML خروجی Jira را بارگذاری کنید.</p>
        </div>
        <div className="acts">
          <Link href="/admin/imports" className="btn ghost sm">
            بازگشت به فهرست ورودها
          </Link>
        </div>
      </div>
      <JiraImportWizard cycles={options} />
    </div>
  );
}
