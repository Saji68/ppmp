import { asc, desc, eq, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb } from '@/db';
import { employees, orgUnits, relationships } from '@/db/schema';
import RelationshipTable, { type RelationshipRow } from '@/components/admin/people/RelationshipTable';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 25;

export default async function RelationshipsPage() {
  const evaluator = alias(employees, 'init_rel_evaluator');
  const target = alias(employees, 'init_rel_target');
  const targetUnit = alias(orgUnits, 'init_rel_target_unit');

  const [totalRow, rows, orgUnitRows] = await Promise.all([
    getDb().select({ c: sql<number>`count(*)::int` }).from(relationships),
    getDb()
      .select({
        id: relationships.id,
        type: relationships.type,
        active: relationships.active,
        note: relationships.note,
        createdAt: relationships.createdAt,
        evaluatorId: relationships.evaluatorId,
        evaluatorName: evaluator.fullName,
        evaluatorCode: evaluator.personnelCode,
        targetId: relationships.targetId,
        targetName: target.fullName,
        targetCode: target.personnelCode,
        targetUnitName: targetUnit.name,
      })
      .from(relationships)
      .innerJoin(evaluator, eq(evaluator.id, relationships.evaluatorId))
      .innerJoin(target, eq(target.id, relationships.targetId))
      .leftJoin(targetUnit, eq(targetUnit.id, target.orgUnitId))
      .orderBy(desc(relationships.createdAt))
      .limit(PAGE_SIZE),
    getDb().select({ id: orgUnits.id, name: orgUnits.name }).from(orgUnits).orderBy(asc(orgUnits.name)),
  ]);

  const total = totalRow[0].c;
  const initialItems: RelationshipRow[] = rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));

  return (
    <div className="content">
      <div className="pagehead">
        <div>
          <h1>روابط ارزیابی</h1>
          <p className="muted small">مدیریت رابطهٔ مدیر مستقیم، ذی‌نفعان و سایر روابط ارزیابی</p>
        </div>
      </div>

      <RelationshipTable initialItems={initialItems} initialTotal={total} pageSize={PAGE_SIZE} orgUnits={orgUnitRows} />
    </div>
  );
}
