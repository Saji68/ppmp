/* ============================================================================
 *  خروجی‌های اکسل (RTL، سربرگ ثابت و پررنگ)
 *
 *  قاعدهٔ مهم: هرچه «محاسبه‌شده» است (نمرهٔ نهایی، وزن‌های واقعی، باند عملکردی،
 *  تگ‌ها، وضعیت ارزیاب‌ها) دقیقاً از analyzeCycle خوانده می‌شود، نه اینکه اینجا
 *  دوباره حساب شود — تا خروجی اکسل همیشه با داشبورد و گزارش فردی یکی باشد.
 *  فقط برای «تمام ارزیابی‌ها» که یک برداشت خام از جدول evaluations است (نه
 *  آماری محاسبه‌شده)، مستقیم از دیتابیس خوانده می‌شود.
 * ==========================================================================*/

import ExcelJS from 'exceljs';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb } from '@/db';
import { employees, evaluationCycles, evaluations, relationships } from '@/db/schema';
import { ApiError } from '@/lib/api';
import { bandOf } from '@/lib/analytics';
import { analyzeCycle, listCycles } from '@/lib/analytics/load';
import { DECISION_LABEL, RELATION_LABEL, SOURCE_LABEL, jDate } from '@/lib/format';

/* ------------------------------------------------------------- زیرساخت ---- */

interface ColumnSpec {
  header: string;
  key: string;
  width?: number;
  numFmt?: string;
}

function newWorkbook(): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'سامانهٔ ارزیابی عملکرد و تجربه همکاری';
  wb.created = new Date();
  return wb;
}

/** برگهٔ RTL با سربرگ پررنگ و ثابت (Frozen) می‌سازد و ردیف‌ها را پر می‌کند */
function buildSheet(
  wb: ExcelJS.Workbook,
  sheetName: string,
  columns: ColumnSpec[],
  rows: Record<string, unknown>[],
): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(sheetName.slice(0, 31), {
    views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }],
  });
  ws.columns = columns.map((c) => ({
    header: c.header,
    key: c.key,
    width: c.width ?? 16,
    style: { font: { name: 'Vazirmatn', size: 11 }, ...(c.numFmt ? { numFmt: c.numFmt } : {}) },
  }));
  const headerRow = ws.getRow(1);
  headerRow.height = 22;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Vazirmatn', size: 11, bold: true };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEAEFF6' } };
  });
  rows.forEach((r) => ws.addRow(r));
  if (columns.length) {
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  }
  return ws;
}

/* ------------------------------------------------------- ۱. تمام ارزیابی‌ها -- */

export async function buildEvaluationsWorkbook(cycleId: string): Promise<ExcelJS.Workbook> {
  const [cycle] = await getDb().select().from(evaluationCycles).where(eq(evaluationCycles.id, cycleId));
  if (!cycle) throw new ApiError('دوره پیدا نشد.', 404);

  const evaluator = alias(employees, 'xlsx_eval_evaluator');
  const target = alias(employees, 'xlsx_eval_target');
  const rows = await getDb()
    .select({
      evaluatorName: evaluator.fullName,
      type: evaluations.type,
      targetName: target.fullName,
      score: evaluations.score,
      scoreLevel: evaluations.scoreLevel,
      comment: evaluations.comment,
      submittedAt: evaluations.submittedAt,
      source: evaluations.source,
    })
    .from(evaluations)
    .innerJoin(evaluator, eq(evaluator.id, evaluations.evaluatorId))
    .innerJoin(target, eq(target.id, evaluations.targetId))
    .where(and(eq(evaluations.cycleId, cycleId), isNull(evaluations.supersededAt)))
    .orderBy(asc(target.fullName), asc(evaluator.fullName));

  const wb = newWorkbook();
  buildSheet(
    wb,
    'تمام ارزیابی‌ها',
    [
      { header: 'دوره', key: 'cycle', width: 22 },
      { header: 'ارزیاب', key: 'evaluator', width: 24 },
      { header: 'نوع رابطه', key: 'type', width: 16 },
      { header: 'فرد', key: 'target', width: 24 },
      { header: 'نمره (٪)', key: 'score', width: 12, numFmt: '0.0' },
      { header: 'سطح', key: 'level', width: 8 },
      { header: 'متن نظر', key: 'comment', width: 55 },
      { header: 'تاریخ ثبت (شمسی)', key: 'date', width: 20 },
      { header: 'منبع', key: 'source', width: 16 },
    ],
    rows.map((r) => ({
      cycle: cycle.title,
      evaluator: r.evaluatorName,
      type: RELATION_LABEL[r.type] ?? r.type,
      target: r.targetName,
      score: r.score,
      level: r.scoreLevel,
      comment: r.comment ?? '',
      date: jDate(r.submittedAt),
      source: SOURCE_LABEL[r.source] ?? r.source,
    })),
  );
  return wb;
}

/* ------------------------------------------------------ ۲. خلاصه هر کارمند -- */

export async function buildSummaryWorkbook(cycleId: string): Promise<ExcelJS.Workbook> {
  const data = await analyzeCycle(cycleId);
  if (!data) throw new ApiError('دوره پیدا نشد.', 404);

  const wb = newWorkbook();
  buildSheet(
    wb,
    'خلاصه هر کارمند',
    [
      { header: 'نام', key: 'name', width: 24 },
      { header: 'کد پرسنلی', key: 'code', width: 14 },
      { header: 'واحد', key: 'unit', width: 20 },
      { header: 'نمرهٔ مدیر (٪)', key: 'mgr', width: 14, numFmt: '0.0' },
      { header: 'میانگین ذی‌نفعان (٪)', key: 'stk', width: 18, numFmt: '0.0' },
      { header: 'وزن مدیر', key: 'wMgr', width: 10, numFmt: '0.00' },
      { header: 'وزن ذی‌نفعان', key: 'wStk', width: 12, numFmt: '0.00' },
      { header: 'نمرهٔ نهایی (٪)', key: 'final', width: 14, numFmt: '0.0' },
      { header: 'باند عملکردی', key: 'band', width: 16 },
      { header: 'تگ‌ها', key: 'tags', width: 32 },
      { header: 'وضعیت تصمیم', key: 'decision', width: 24 },
      { header: 'نمرهٔ تأییدشده (٪)', key: 'approved', width: 16, numFmt: '0.0' },
    ],
    // ترتیب سطرها مطابق فهرست اصلی کارکنان است (نه مرتب‌شده بر اساس تگ)، درست
    // مثل خروجی exportXlsx نسخهٔ قبلی که روی S.res.peopleByRow کار می‌کرد
    data.result.peopleByRow.map((p) => ({
      name: p.name,
      code: p.personnelCode ?? '',
      unit: p.orgUnit ?? '',
      mgr: p.mgrScore,
      stk: p.stkMean,
      wMgr: p.wMgrUsed || null,
      wStk: p.wStkUsed || null,
      final: p.final,
      band: p.final === null ? '' : bandOf(p.final).label,
      tags: p.tags.join('، '),
      decision: DECISION_LABEL[p.decision?.status ?? 'NONE'],
      approved: p.approved,
    })),
  );
  return wb;
}

/* ------------------------------------------------- ۳. وضعیت تکمیل ارزیاب‌ها -- */

export async function buildReviewersWorkbook(cycleId: string): Promise<ExcelJS.Workbook> {
  const data = await analyzeCycle(cycleId);
  if (!data) throw new ApiError('دوره پیدا نشد.', 404);

  const wb = newWorkbook();
  buildSheet(
    wb,
    'وضعیت تکمیل ارزیاب‌ها',
    [
      { header: 'ارزیاب', key: 'name', width: 24 },
      { header: 'تخصیص', key: 'assigned', width: 10 },
      { header: 'ثبت‌شده', key: 'done', width: 10 },
      { header: 'باقی‌مانده', key: 'missing', width: 10 },
      { header: 'درصد', key: 'pct', width: 10, numFmt: '0.0' },
      { header: 'میانگین نمرهٔ داده‌شده (٪)', key: 'avg', width: 20, numFmt: '0.0' },
      { header: 'سبک', key: 'style', width: 12 },
    ],
    data.result.reviewers.map((r) => ({
      name: r.name,
      assigned: r.assigned,
      done: r.done,
      missing: r.missing,
      pct: Math.round(r.pct * 1000) / 10,
      avg: r.avg,
      style: r.style,
    })),
  );
  return wb;
}

/* ------------------------------------------------------------ ۴. روابط ---- */

/** مستقل از دوره است؛ روابط ارزیابی در دیتابیس به دوره وابسته نیستند */
export async function buildRelationshipsWorkbook(): Promise<ExcelJS.Workbook> {
  const evaluator = alias(employees, 'xlsx_rel_evaluator');
  const target = alias(employees, 'xlsx_rel_target');
  const rows = await getDb()
    .select({
      evaluatorName: evaluator.fullName,
      targetName: target.fullName,
      type: relationships.type,
      active: relationships.active,
    })
    .from(relationships)
    .innerJoin(evaluator, eq(evaluator.id, relationships.evaluatorId))
    .innerJoin(target, eq(target.id, relationships.targetId))
    .orderBy(asc(target.fullName), asc(evaluator.fullName));

  const wb = newWorkbook();
  buildSheet(
    wb,
    'روابط ارزیابی',
    [
      { header: 'ارزیاب', key: 'evaluator', width: 24 },
      { header: 'فرد', key: 'target', width: 24 },
      { header: 'نوع رابطه', key: 'type', width: 16 },
      { header: 'وضعیت', key: 'status', width: 12 },
    ],
    rows.map((r) => ({
      evaluator: r.evaluatorName,
      target: r.targetName,
      type: RELATION_LABEL[r.type] ?? r.type,
      status: r.active ? 'فعال' : 'غیرفعال',
    })),
  );
  return wb;
}

/* -------------------------------------------------- ۵. نتایج بر اساس دوره -- */

/** یک سطر برای هر «کارمند در یک دوره» تا بشود دوره‌ها را کنار هم مقایسه کرد */
export async function buildCycleComparisonWorkbook(): Promise<ExcelJS.Workbook> {
  const cycles = await listCycles();
  const rows: Record<string, unknown>[] = [];
  for (const c of cycles) {
    const data = await analyzeCycle(c.id);
    if (!data) continue;
    data.result.peopleByRow.forEach((p) => {
      rows.push({
        cycle: c.title,
        year: c.jalaliYear,
        name: p.name,
        code: p.personnelCode ?? '',
        unit: p.orgUnit ?? '',
        mgr: p.mgrScore,
        stk: p.stkMean,
        final: p.final,
        band: p.final === null ? '' : bandOf(p.final).label,
        tag: p.tag,
      });
    });
  }

  const wb = newWorkbook();
  buildSheet(
    wb,
    'نتایج بر اساس دوره',
    [
      { header: 'دوره', key: 'cycle', width: 20 },
      { header: 'سال شمسی', key: 'year', width: 10 },
      { header: 'نام', key: 'name', width: 24 },
      { header: 'کد پرسنلی', key: 'code', width: 14 },
      { header: 'واحد', key: 'unit', width: 20 },
      { header: 'نمرهٔ مدیر (٪)', key: 'mgr', width: 14, numFmt: '0.0' },
      { header: 'میانگین ذی‌نفعان (٪)', key: 'stk', width: 18, numFmt: '0.0' },
      { header: 'نمرهٔ نهایی (٪)', key: 'final', width: 14, numFmt: '0.0' },
      { header: 'باند عملکردی', key: 'band', width: 16 },
      { header: 'تگ', key: 'tag', width: 20 },
    ],
    rows,
  );
  return wb;
}

/* ---------------------------------------------------------------- Dispatcher -- */

export type ExportKind = 'evaluations' | 'summary' | 'reviewers' | 'relationships' | 'cycles';

export const EXPORT_KINDS: ExportKind[] = ['evaluations', 'summary', 'reviewers', 'relationships', 'cycles'];

/** نام فارسیِ هر خروجی — برای عنوان کاربرگ و نام فایل دانلودی استفاده می‌شود */
export const EXPORT_FILE_LABEL: Record<ExportKind, string> = {
  evaluations: 'تمام ارزیابی‌ها',
  summary: 'خلاصه هر کارمند',
  reviewers: 'وضعیت تکمیل ارزیاب‌ها',
  relationships: 'روابط ارزیابی',
  cycles: 'نتایج بر اساس دوره',
};

/** فقط این دو خروجی به دوره وابسته نیستند (روابط سراسری‌اند، مقایسه شامل همهٔ دوره‌هاست) */
export const EXPORT_NEEDS_CYCLE: Record<ExportKind, boolean> = {
  evaluations: true,
  summary: true,
  reviewers: true,
  relationships: false,
  cycles: false,
};

export async function buildExportWorkbook(kind: ExportKind, cycleId?: string): Promise<ExcelJS.Workbook> {
  if (EXPORT_NEEDS_CYCLE[kind] && !cycleId) {
    throw new ApiError('برای این خروجی باید دوره را انتخاب کنید.', 422);
  }
  switch (kind) {
    case 'evaluations':
      return buildEvaluationsWorkbook(cycleId as string);
    case 'summary':
      return buildSummaryWorkbook(cycleId as string);
    case 'reviewers':
      return buildReviewersWorkbook(cycleId as string);
    case 'relationships':
      return buildRelationshipsWorkbook();
    case 'cycles':
      return buildCycleComparisonWorkbook();
    default:
      throw new ApiError('نوع خروجی نامعتبر است.', 422);
  }
}
