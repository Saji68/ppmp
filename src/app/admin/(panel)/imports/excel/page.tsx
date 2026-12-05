import Link from 'next/link';
import ExcelImportWizard from '@/components/admin/imports/ExcelImportWizard';

export const dynamic = 'force-dynamic';

export default function ExcelImportPage() {
  return (
    <div className="content">
      <div className="pagehead">
        <div>
          <h1>ورود افراد و روابط از اکسل</h1>
          <p className="muted small">فایل را بارگذاری کنید، ستون‌ها را نگاشت کنید، سپس پیش‌نمایش را بررسی و تأیید کنید.</p>
        </div>
        <div className="acts">
          <Link href="/admin/imports" className="btn ghost sm">
            بازگشت به فهرست ورودها
          </Link>
        </div>
      </div>
      <ExcelImportWizard />
    </div>
  );
}
