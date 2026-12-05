import Link from 'next/link';
import { notFound } from 'next/navigation';
import { and, asc, eq, or, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { employees, evaluations, orgUnits, relationships } from '@/db/schema';
import { fa, RELATION_LABEL } from '@/lib/format';
import EmployeeForm from '@/components/admin/people/EmployeeForm';
import RelationshipEditor from '@/components/admin/people/RelationshipEditor';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EmployeeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();

  const [employee] = await getDb().select().from(employees).where(eq(employees.id, id));
  if (!employee) notFound();

  const [orgUnitRows, managerRows, stakeholderRows, evaluatesRows, evalCountRow] = await Promise.all([
    getDb().select({ id: orgUnits.id, name: orgUnits.name }).from(orgUnits).orderBy(asc(orgUnits.name)),
    getDb()
      .select({
        relationshipId: relationships.id,
        id: employees.id,
        fullName: employees.fullName,
        personnelCode: employees.personnelCode,
        orgUnitName: orgUnits.name,
      })
      .from(relationships)
      .innerJoin(employees, eq(employees.id, relationships.evaluatorId))
      .leftJoin(orgUnits, eq(orgUnits.id, employees.orgUnitId))
      .where(and(eq(relationships.targetId, id), eq(relationships.type, 'MANAGER'), eq(relationships.active, true)))
      .limit(1),
    getDb()
      .select({
        relationshipId: relationships.id,
        id: employees.id,
        fullName: employees.fullName,
        personnelCode: employees.personnelCode,
        orgUnitName: orgUnits.name,
      })
      .from(relationships)
      .innerJoin(employees, eq(employees.id, relationships.evaluatorId))
      .leftJoin(orgUnits, eq(orgUnits.id, employees.orgUnitId))
      .where(and(eq(relationships.targetId, id), eq(relationships.type, 'STAKEHOLDER'), eq(relationships.active, true)))
      .orderBy(asc(employees.fullName)),
    getDb()
      .select({
        relationshipId: relationships.id,
        type: relationships.type,
        id: employees.id,
        fullName: employees.fullName,
        personnelCode: employees.personnelCode,
        orgUnitName: orgUnits.name,
      })
      .from(relationships)
      .innerJoin(employees, eq(employees.id, relationships.targetId))
      .leftJoin(orgUnits, eq(orgUnits.id, employees.orgUnitId))
      .where(and(eq(relationships.evaluatorId, id), eq(relationships.active, true)))
      .orderBy(asc(employees.fullName)),
    getDb()
      .select({ c: sql<number>`count(*)::int` })
      .from(evaluations)
      .where(or(eq(evaluations.evaluatorId, id), eq(evaluations.targetId, id))),
  ]);

  const manager = managerRows[0] ?? null;
  const evalCount = evalCountRow[0].c;

  return (
    <div className="content">
      <div className="pagehead">
        <div>
          <h1>{employee.fullName}</h1>
          <p className="muted small">
            {employee.personnelCode ? `کد پرسنلی ${fa(employee.personnelCode)}` : 'بدون کد پرسنلی'}
            {employee.position ? ` — ${employee.position}` : ''}
          </p>
        </div>
        <div className="acts">
          <Link href="/admin/employees" className="btn ghost sm">
            بازگشت به فهرست افراد
          </Link>
        </div>
      </div>

      <div className="grid2">
        <EmployeeForm
          mode="edit"
          orgUnits={orgUnitRows}
          employee={{
            id: employee.id,
            fullName: employee.fullName,
            personnelCode: employee.personnelCode,
            position: employee.position,
            orgUnitId: employee.orgUnitId,
            email: employee.email,
            note: employee.note,
            active: employee.active,
            archivedAt: employee.archivedAt ? employee.archivedAt.toISOString() : null,
            evaluationCount: evalCount,
          }}
        />

        <RelationshipEditor employeeId={employee.id} manager={manager} stakeholders={stakeholderRows} />
      </div>

      <div className="panel mt14">
        <h3>افرادی که این فرد ارزیابی می‌کند</h3>
        {evaluatesRows.length === 0 ? (
          <p className="hint">این فرد در حال حاضر مسئول ارزیابی کسی نیست.</p>
        ) : (
          <div className="tablewrap">
            <table>
              <thead>
                <tr>
                  <th>نام</th>
                  <th>کد پرسنلی</th>
                  <th>واحد</th>
                  <th>نوع رابطه</th>
                </tr>
              </thead>
              <tbody>
                {evaluatesRows.map((r) => (
                  <tr key={r.relationshipId}>
                    <td className="nm">
                      <Link href={`/admin/employees/${r.id}`}>{r.fullName}</Link>
                    </td>
                    <td className="num">{r.personnelCode ? fa(r.personnelCode) : '—'}</td>
                    <td>{r.orgUnitName ?? '—'}</td>
                    <td>
                      <span className="tag t-brand">{RELATION_LABEL[r.type] ?? r.type}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
