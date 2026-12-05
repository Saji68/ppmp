import Sidebar from '@/components/admin/Sidebar';
import { requireAdmin } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const user = await requireAdmin();
  return (
    <div className="admin">
      <Sidebar user={{ name: user.name, role: user.role }} />
      <div className="main">{children}</div>
    </div>
  );
}
