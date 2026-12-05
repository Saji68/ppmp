import { asc } from 'drizzle-orm';
import { getDb } from '@/db';
import { orgUnits } from '@/db/schema';
import EmployeeForm from '@/components/admin/people/EmployeeForm';

export const dynamic = 'force-dynamic';

export default async function NewEmployeePage() {
  const orgUnitRows = await getDb().select({ id: orgUnits.id, name: orgUnits.name }).from(orgUnits).orderBy(asc(orgUnits.name));

  return (
    <div className="content">
      <div className="pagehead">
        <div>
          <h1>افزودن فرد</h1>
          <p className="muted small">ثبت کارمند تازه در سامانه</p>
        </div>
      </div>
      <EmployeeForm mode="create" orgUnits={orgUnitRows} />
    </div>
  );
}
