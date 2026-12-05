/* ============================================================================
 *  Import اکسل «افراد و روابط»
 *  پورت گستراندهٔ parseStakeholders از core.js (بخش «۵. خواندن فایل ذی‌نفعان»):
 *  آن نسخه فقط ستون‌های ثابت «نام همکار | مدیر مستقیم | ذی‌نفع ۱..۳» را می‌خواند؛
 *  اینجا به یک مدل «نگاشت ستون» تعمیم داده شده تا ادمین از هر آرایش ستونی
 *  (و هر تعداد ستون ذی‌نفع) بتواند افراد و روابط را وارد کند.
 *
 *  جریان کار همیشه سه‌مرحله‌ای است:
 *    inspect  → سربرگ‌ها و چند سطر نمونه را برمی‌گرداند تا ادمین نگاشت را تأیید کند
 *    preview  → با همان نگاشت، خروجی کامل (بدون نوشتن در دیتابیس) می‌سازد
 *    commit   → همان پردازش را دوباره (روی وضعیت تازهٔ دیتابیس) انجام و ذخیره می‌کند
 *  دوباره‌سازی preview/commit از روی فایل خام باعث می‌شود هیچ‌گاه بین دو مرحله
 *  دادهٔ بزرگ یا ناسازگار روی کلاینت جابه‌جا نشود و Import همیشه Idempotent بماند
 *  (اجرای دوباره روی همان فایل چیزی حذف یا تکراری نمی‌سازد؛ رکوردهای از پیش
 *  موجود دوباره «تطبیق» می‌خورند، نه «ساخته»).
 * ==========================================================================*/

import ExcelJS from 'exceljs';
import { Readable } from 'node:stream';
import { eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { employees, importBatches, orgUnits, relationships, type Employee } from '@/db/schema';
import { ApiError } from '@/lib/api';
import { enDigits, normText, simFaFa } from '@/lib/analytics/text';

/** حداکثر حجم فایل ورودی؛ در Route Handler هم اعمال می‌شود */
export const EXCEL_MAX_BYTES = 10 * 1024 * 1024;
/** آستانهٔ تطبیق فازی نام‌ها (طبق قاعدهٔ کار) */
const FUZZY_MIN = 0.9;

/* ------------------------------------------------------------- نگاشت ستون --- */

export type ExcelColumnRole =
  | 'fullName'
  | 'personnelCode'
  | 'orgUnit'
  | 'position'
  | 'manager'
  | 'stakeholder';

export const EXCEL_ROLE_LABEL: Record<ExcelColumnRole, string> = {
  fullName: 'نام',
  personnelCode: 'کد پرسنلی',
  orgUnit: 'واحد سازمانی',
  position: 'سمت',
  manager: 'مدیر مستقیم',
  stakeholder: 'ذی‌نفع',
};

export interface MappedColumn {
  index: number;
  role: ExcelColumnRole | null;
}

export interface ColumnMapping {
  headerRowIndex: number;
  columns: MappedColumn[];
}

export interface ExcelInspectResult {
  fileName: string;
  totalFileRows: number;
  headerRowIndex: number;
  headers: string[];
  sampleRows: string[][];
  dataRowCount: number;
  suggestedMapping: ColumnMapping;
  warnings: string[];
}

/* واژگان راهنما برای حدس خودکار نقش هر ستون از روی متن سربرگ آن.
   برای هر نقش، مشخص‌ترین (طولانی‌ترین) عبارتی که در سربرگ دیده شود برنده است
   تا مثلاً «مدیر مستقیم» به‌جای «نام»، به‌درستی manager تشخیص داده شود. */
const HEADER_HINTS: Record<ExcelColumnRole, string[]> = {
  fullName: ['نام همکار', 'نام و نام خانوادگی', 'همکار', 'نام'],
  personnelCode: ['کد پرسنلی', 'کدپرسنلی', 'شماره پرسنلی', 'کد کارمندی'],
  orgUnit: ['واحد سازمانی', 'واحد', 'دپارتمان', 'بخش'],
  position: ['سمت سازمانی', 'سمت', 'عنوان شغلی'],
  manager: ['مدیر مستقیم', 'سرپرست مستقیم', 'مدیر'],
  stakeholder: ['ذی نفع', 'ذینفع', 'stakeholder'],
};
const ROLE_LIST = Object.keys(HEADER_HINTS) as ExcelColumnRole[];

function guessRole(headerText: string): ExcelColumnRole | null {
  const h = normText(headerText);
  if (!h) return null;
  let best: { role: ExcelColumnRole; len: number } | null = null;
  for (const role of ROLE_LIST) {
    for (const hint of HEADER_HINTS[role]) {
      if (h.includes(hint) && (!best || hint.length > best.len)) best = { role, len: hint.length };
    }
  }
  return best?.role ?? null;
}

/* ----------------------------------------------------------- خواندن فایل --- */

function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object') {
    const anyV = v as { text?: unknown; result?: unknown; richText?: { text: string }[] };
    if (Array.isArray(anyV.richText)) return anyV.richText.map((r) => r.text).join('');
    if (typeof anyV.text === 'string') return anyV.text;
    if (anyV.result !== undefined && anyV.result !== null) return String(anyV.result);
    return '';
  }
  return String(v);
}

/** فایل .xlsx/.xls/.csv را به آرایهٔ دوبعدیِ متن خام تبدیل می‌کند */
async function readRows(buffer: Buffer, fileName: string): Promise<string[][]> {
  const wb = new ExcelJS.Workbook();
  const isCsv = /\.csv$/i.test(fileName);
  let ws: ExcelJS.Worksheet | undefined;
  if (isCsv) {
    ws = await wb.csv.read(Readable.from(buffer));
  } else {
    try {
      await wb.xlsx.load(buffer as unknown as ExcelJS.Buffer);
      ws = wb.worksheets[0];
    } catch {
      // شاید فایل در واقع CSV با پسوند نادرست باشد؛ یک‌بار دیگر امتحان می‌شود
      ws = await new ExcelJS.Workbook().csv.read(Readable.from(buffer));
    }
  }
  if (!ws) throw new ApiError('کاربرگی در فایل پیدا نشد.', 422);

  const rows: string[][] = [];
  const colCount = ws.columnCount || 0;
  ws.eachRow({ includeEmpty: true }, (row) => {
    const n = Math.max(colCount, row.cellCount);
    const cells: string[] = [];
    for (let c = 1; c <= n; c++) cells.push(cellText(row.getCell(c).value));
    rows.push(cells);
  });
  return rows;
}

/** مرحلهٔ ۱: سربرگ‌ها، چند سطر نمونه و نگاشت پیشنهادی را برمی‌گرداند */
export async function inspectExcelFile(buffer: Buffer, fileName: string): Promise<ExcelInspectResult> {
  if (buffer.byteLength > EXCEL_MAX_BYTES) {
    throw new ApiError('حجم فایل بیش از حد مجاز (۱۰ مگابایت) است.', 413);
  }
  const rawRows = await readRows(buffer, fileName);
  const rows = rawRows.map((r) => r.map((c) => c.trim()));
  const warnings: string[] = [];
  if (!rows.some((r) => r.some((c) => c))) {
    return {
      fileName,
      totalFileRows: 0,
      headerRowIndex: 0,
      headers: [],
      sampleRows: [],
      dataRowCount: 0,
      suggestedMapping: { headerRowIndex: 0, columns: [] },
      warnings: ['فایل خالی است.'],
    };
  }

  let headerRowIndex = 0;
  let found = false;
  const scanLimit = Math.min(rows.length, 10);
  for (let i = 0; i < scanLimit; i++) {
    const roles = rows[i].map(guessRole);
    if (roles.includes('fullName') || roles.includes('manager')) {
      headerRowIndex = i;
      found = true;
      break;
    }
  }
  if (!found) warnings.push('ردیف سربرگ به‌صورت خودکار شناسایی نشد؛ ردیف اول فایل به‌عنوان سربرگ در نظر گرفته شد.');

  const headerRow = rows[headerRowIndex] || [];
  const columns: MappedColumn[] = headerRow.map((h, index) => ({ index, role: guessRole(h) }));
  const seenSingular = new Set<ExcelColumnRole>();
  for (const c of columns) {
    if (c.role && c.role !== 'stakeholder') {
      if (seenSingular.has(c.role)) c.role = null;
      else seenSingular.add(c.role);
    }
  }

  const dataRows = rawRows.slice(headerRowIndex + 1).filter((r) => r.some((c) => normText(c)));
  if (!dataRows.length) warnings.push('هیچ سطر داده‌ای زیر سربرگ پیدا نشد.');

  return {
    fileName,
    totalFileRows: rows.length,
    headerRowIndex,
    headers: headerRow,
    sampleRows: dataRows.slice(0, 8).map((r) => r.map((c) => c.trim())),
    dataRowCount: dataRows.length,
    suggestedMapping: { headerRowIndex, columns },
    warnings,
  };
}

/* -------------------------------------------------------- اعتبارسنجی نگاشت -- */

interface ResolvedMapping {
  fullName: number;
  personnelCode: number | null;
  orgUnit: number | null;
  position: number | null;
  manager: number | null;
  stakeholderIdx: number[];
}

export function resolveMapping(mapping: ColumnMapping): ResolvedMapping {
  const byRole: Record<Exclude<ExcelColumnRole, 'stakeholder'>, number | null> = {
    fullName: null,
    personnelCode: null,
    orgUnit: null,
    position: null,
    manager: null,
  };
  const stakeholderIdx: number[] = [];
  for (const c of mapping.columns) {
    if (!c.role) continue;
    if (c.role === 'stakeholder') {
      stakeholderIdx.push(c.index);
      continue;
    }
    if (byRole[c.role] !== null) {
      throw new ApiError(`ستون «${EXCEL_ROLE_LABEL[c.role]}» را نمی‌توان به بیش از یک ستون نسبت داد.`, 422);
    }
    byRole[c.role] = c.index;
  }
  const fullName = byRole.fullName;
  if (fullName === null) {
    throw new ApiError('ستون «نام» را مشخص کنید؛ بدون آن نمی‌توان افراد را در فایل شناسایی کرد.', 422);
  }
  return { ...byRole, fullName, stakeholderIdx };
}

/* -------------------------------------------------------- تطبیق با دیتابیس -- */

type EmpLite = Pick<Employee, 'id' | 'fullName' | 'normalizedName' | 'personnelCode' | 'aliases' | 'orgUnitId' | 'position'>;

interface EmployeeIndex {
  all: EmpLite[];
  byCode: Map<string, EmpLite>;
  byName: Map<string, EmpLite[]>;
}

async function loadEmployeeIndex(): Promise<EmployeeIndex> {
  const rows = await getDb()
    .select({
      id: employees.id,
      fullName: employees.fullName,
      normalizedName: employees.normalizedName,
      personnelCode: employees.personnelCode,
      aliases: employees.aliases,
      orgUnitId: employees.orgUnitId,
      position: employees.position,
    })
    .from(employees);

  const byCode = new Map<string, EmpLite>();
  const byName = new Map<string, EmpLite[]>();
  for (const r of rows) {
    if (r.personnelCode) byCode.set(r.personnelCode, r);
    const names = new Set([r.normalizedName, ...r.aliases.map((a) => normText(a))].filter(Boolean));
    for (const n of names) {
      const list = byName.get(n) || [];
      list.push(r);
      byName.set(n, list);
    }
  }
  return { all: rows, byCode, byName };
}

interface MatchCandidate {
  id: string;
  name: string;
  score: number;
}

type MatchResult =
  | { kind: 'new' }
  | { kind: 'matched'; employee: EmpLite; matchedBy: 'personnelCode' | 'normalizedName' | 'fuzzy' }
  | { kind: 'ambiguous'; candidates: MatchCandidate[] };

/** تطبیق یک نام (به‌همراه کد پرسنلیِ اختیاری) با کارمندان موجود؛ هیچ‌گاه حدس نمی‌زند */
function matchEmployee(name: string, code: string | null, idx: EmployeeIndex): MatchResult {
  if (code) {
    const byCode = idx.byCode.get(code);
    if (byCode) return { kind: 'matched', employee: byCode, matchedBy: 'personnelCode' };
  }
  const exact = idx.byName.get(name);
  if (exact && exact.length === 1) return { kind: 'matched', employee: exact[0], matchedBy: 'normalizedName' };
  if (exact && exact.length > 1) {
    return { kind: 'ambiguous', candidates: exact.map((e) => ({ id: e.id, name: e.fullName, score: 1 })) };
  }

  const near: MatchCandidate[] = [];
  for (const e of idx.all) {
    const score = Math.max(simFaFa(name, e.normalizedName), 0, ...e.aliases.map((a) => simFaFa(name, normText(a))));
    if (score >= FUZZY_MIN) near.push({ id: e.id, name: e.fullName, score: Math.round(score * 100) / 100 });
  }
  if (near.length === 1) return { kind: 'matched', employee: idx.all.find((e) => e.id === near[0].id)!, matchedBy: 'fuzzy' };
  if (near.length > 1) return { kind: 'ambiguous', candidates: near };
  return { kind: 'new' };
}

/* ------------------------------------------------------------- خروجی عمومی -- */

export interface NewEmployeeItem {
  row: number;
  fullName: string;
  personnelCode: string | null;
  orgUnitName: string | null;
  position: string | null;
  managerName: string | null;
  stakeholderNames: string[];
}

export interface UpdatedEmployeeItem {
  row: number;
  employeeId: string;
  fullName: string;
  matchedBy: 'personnelCode' | 'normalizedName' | 'fuzzy';
  changes: Record<string, { from: string | null; to: string | null }>;
}

export interface NewRelationshipItem {
  row: number;
  evaluatorName: string;
  targetName: string;
  type: 'MANAGER' | 'STAKEHOLDER';
}

export interface ImportConflict {
  row: number;
  field: 'employee' | 'manager' | 'stakeholder';
  name: string;
  reason: string;
  candidates: MatchCandidate[];
}

export interface ExcelImportPreview {
  newEmployees: NewEmployeeItem[];
  updatedEmployees: UpdatedEmployeeItem[];
  newRelationships: NewRelationshipItem[];
  conflicts: ImportConflict[];
  warnings: string[];
}

/* داده‌های میانی هر سطر (برای اشتراک بین preview و commit) */
interface ParsedRow {
  row: number;
  fullNameRaw: string;
  normalizedName: string;
  personnelCode: string | null;
  orgUnitName: string | null;
  position: string | null;
  managerRaw: string | null;
  stakeholderRaw: string[];
}

type SubjectResolution =
  | { kind: 'new'; draftIndex: number }
  | { kind: 'matched'; employeeId: string; employee: EmpLite; matchedBy: 'personnelCode' | 'normalizedName' | 'fuzzy' }
  | { kind: 'ambiguous' };

/** ارجاع به «فرد» یک ردیف — یا کارمند موجود، یا کارمندی که تازه در همین Import ساخته می‌شود */
type PersonRef = { kind: 'existing'; id: string; name: string } | { kind: 'new'; draftIndex: number; name: string };

interface RelationshipSpec {
  row: number;
  evaluator: PersonRef;
  target: PersonRef;
  type: 'MANAGER' | 'STAKEHOLDER';
}

interface ImportPlan {
  drafts: NewEmployeeItem[];
  updated: UpdatedEmployeeItem[];
  relationSpecs: RelationshipSpec[];
  conflicts: ImportConflict[];
  warnings: string[];
  orgUnitByName: Map<string, string | null>; // نام واحد → شناسهٔ موجود (یا null اگر باید ساخته شود)
}

function firstDataRows(rows: string[][], headerRowIndex: number): { cells: string[]; rowNumber: number }[] {
  const out: { cells: string[]; rowNumber: number }[] = [];
  for (let i = headerRowIndex + 1; i < rows.length; i++) {
    const cells = rows[i];
    if (cells.some((c) => normText(c))) out.push({ cells, rowNumber: i + 1 });
  }
  return out;
}

function cellOf(cells: string[], index: number | null): string {
  if (index === null) return '';
  return (cells[index] ?? '').trim();
}

/** هستهٔ مشترک preview/commit: فایل را با نگاشت داده‌شده پردازش و برنامهٔ ورود را می‌سازد */
async function buildPlan(rows: string[][], mapping: ColumnMapping): Promise<ImportPlan> {
  const resolved = resolveMapping(mapping);
  const dataRows = firstDataRows(rows, mapping.headerRowIndex);
  const warnings: string[] = [];
  if (!dataRows.length) warnings.push('هیچ سطر دادهٔ معتبری برای ورود پیدا نشد.');

  const parsed: ParsedRow[] = [];
  for (const { cells, rowNumber } of dataRows) {
    const fullNameRaw = cellOf(cells, resolved.fullName);
    if (!fullNameRaw) continue; // بدون نام، سطر قابل شناسایی نیست (مطابق قاعدهٔ نسخهٔ قبلی)
    const codeRaw = enDigits(cellOf(cells, resolved.personnelCode)).trim();
    parsed.push({
      row: rowNumber,
      fullNameRaw,
      normalizedName: normText(fullNameRaw),
      personnelCode: codeRaw || null,
      orgUnitName: cellOf(cells, resolved.orgUnit) || null,
      position: cellOf(cells, resolved.position) || null,
      managerRaw: cellOf(cells, resolved.manager) || null,
      stakeholderRaw: resolved.stakeholderIdx.map((i) => cellOf(cells, i)).filter(Boolean),
    });
  }

  const [empIdx, orgUnitRows] = await Promise.all([
    loadEmployeeIndex(),
    getDb().select({ id: orgUnits.id, name: orgUnits.name }).from(orgUnits),
  ]);
  const orgUnitByName = new Map<string, string | null>();
  orgUnitRows.forEach((u) => orgUnitByName.set(normText(u.name), u.id));
  const orgUnitNameById = new Map(orgUnitRows.map((u) => [u.id, u.name]));

  const drafts: NewEmployeeItem[] = [];
  const updated: UpdatedEmployeeItem[] = [];
  const conflicts: ImportConflict[] = [];
  const subjectByRow = new Map<number, SubjectResolution>();
  /* نام‌های متعارف همین فایل → PersonRef، تا مدیر/ذی‌نفعی که خودش هم «نام همکار»
     یکی دیگر از سطرهاست، بدون نیاز به جست‌وجوی دوبارهٔ دیتابیس شناسایی شود */
  const fileIndex = new Map<string, PersonRef>();

  parsed.forEach((p) => {
    if (!orgUnitByName.has(normText(p.orgUnitName || ''))) {
      if (p.orgUnitName) orgUnitByName.set(normText(p.orgUnitName), null); // باید ساخته شود
    }
    const match = matchEmployee(p.normalizedName, p.personnelCode, empIdx);
    if (match.kind === 'ambiguous') {
      conflicts.push({
        row: p.row,
        field: 'employee',
        name: p.fullNameRaw,
        reason: 'این نام با بیش از یک کارمند موجود هم‌خوانی دارد؛ به‌صورت خودکار قابل تطبیق نیست.',
        candidates: match.candidates,
      });
      subjectByRow.set(p.row, { kind: 'ambiguous' });
      return;
    }
    if (match.kind === 'new') {
      const draftIndex = drafts.length;
      drafts.push({
        row: p.row,
        fullName: p.fullNameRaw,
        personnelCode: p.personnelCode,
        orgUnitName: p.orgUnitName,
        position: p.position,
        managerName: p.managerRaw,
        stakeholderNames: p.stakeholderRaw,
      });
      subjectByRow.set(p.row, { kind: 'new', draftIndex });
      fileIndex.set(p.normalizedName, { kind: 'new', draftIndex, name: p.fullNameRaw });
      return;
    }

    // matched: اختلاف فیلدها را برای گزارش «به‌روزرسانی» محاسبه می‌کنیم
    const emp = match.employee;
    const changes: UpdatedEmployeeItem['changes'] = {};
    if (p.fullNameRaw && normText(p.fullNameRaw) !== emp.normalizedName) {
      changes.fullName = { from: emp.fullName, to: p.fullNameRaw };
    }
    if (p.personnelCode && p.personnelCode !== emp.personnelCode) {
      changes.personnelCode = { from: emp.personnelCode, to: p.personnelCode };
    }
    if (p.position && normText(p.position) !== normText(emp.position || '')) {
      changes.position = { from: emp.position, to: p.position };
    }
    if (p.orgUnitName) {
      const currentUnitName = emp.orgUnitId ? orgUnitNameById.get(emp.orgUnitId) || null : null;
      if (normText(p.orgUnitName) !== normText(currentUnitName || '')) {
        changes.orgUnit = { from: currentUnitName, to: p.orgUnitName };
      }
    }
    updated.push({ row: p.row, employeeId: emp.id, fullName: emp.fullName, matchedBy: match.matchedBy, changes });
    subjectByRow.set(p.row, { kind: 'matched', employeeId: emp.id, employee: emp, matchedBy: match.matchedBy });
    fileIndex.set(p.normalizedName, { kind: 'existing', id: emp.id, name: emp.fullName });
  });

  /** نام مدیر/ذی‌نفع را اول در همین فایل، سپس در دیتابیس (دقیق، بعد فازی) پیدا می‌کند */
  function resolveReference(rawName: string): { ref: PersonRef | null; conflict?: MatchCandidate[] } {
    const name = normText(rawName);
    if (!name) return { ref: null };
    const inFile = fileIndex.get(name);
    if (inFile) return { ref: inFile };
    const m = matchEmployee(name, null, empIdx);
    if (m.kind === 'matched') return { ref: { kind: 'existing', id: m.employee.id, name: m.employee.fullName } };
    if (m.kind === 'ambiguous') return { ref: null, conflict: m.candidates };
    return { ref: null };
  }

  const relationSpecs: RelationshipSpec[] = [];
  const seenRelKey = new Set<string>();
  const refKey = (r: PersonRef) => (r.kind === 'existing' ? `e:${r.id}` : `n:${r.draftIndex}`);

  parsed.forEach((p) => {
    const subj = subjectByRow.get(p.row);
    if (!subj || subj.kind === 'ambiguous') return; // فرد این سطر مبهم است؛ رابطه‌ای برایش ساخته نمی‌شود
    const target: PersonRef =
      subj.kind === 'new'
        ? { kind: 'new', draftIndex: subj.draftIndex, name: p.fullNameRaw }
        : { kind: 'existing', id: subj.employeeId, name: subj.employee.fullName };

    const refs: { raw: string | null; type: 'MANAGER' | 'STAKEHOLDER'; field: 'manager' | 'stakeholder' }[] = [
      { raw: p.managerRaw, type: 'MANAGER', field: 'manager' },
      ...p.stakeholderRaw.map((s) => ({ raw: s, type: 'STAKEHOLDER' as const, field: 'stakeholder' as const })),
    ];
    for (const r of refs) {
      if (!r.raw) continue;
      if (normText(r.raw) === normText(p.fullNameRaw)) continue; // فرد نمی‌تواند ارزیاب خودش باشد
      const { ref, conflict } = resolveReference(r.raw);
      if (conflict) {
        conflicts.push({
          row: p.row,
          field: r.field,
          name: r.raw,
          reason: 'این نام با بیش از یک کارمند موجود هم‌خوانی دارد؛ به‌صورت خودکار قابل تطبیق نیست.',
          candidates: conflict,
        });
        continue;
      }
      if (!ref) {
        conflicts.push({
          row: p.row,
          field: r.field,
          name: r.raw,
          reason: 'این نام نه در همین فایل و نه در فهرست کارمندان موجود پیدا نشد.',
          candidates: [],
        });
        continue;
      }
      const key = `${refKey(ref)}|${refKey(target)}|${r.type}`;
      if (seenRelKey.has(key)) continue;
      seenRelKey.add(key);
      relationSpecs.push({ row: p.row, evaluator: ref, target, type: r.type });
    }
  });

  return { drafts, updated, relationSpecs, conflicts, warnings, orgUnitByName };
}

function toPreview(plan: ImportPlan, existingRelKeys: Set<string>): ExcelImportPreview {
  const newRelationships: NewRelationshipItem[] = [];
  let skippedExisting = 0;
  for (const spec of plan.relationSpecs) {
    if (spec.evaluator.kind === 'existing' && spec.target.kind === 'existing') {
      const key = `${spec.evaluator.id}|${spec.target.id}|${spec.type}`;
      if (existingRelKeys.has(key)) {
        skippedExisting++;
        continue;
      }
    }
    newRelationships.push({
      row: spec.row,
      evaluatorName: spec.evaluator.name,
      targetName: spec.target.name,
      type: spec.type,
    });
  }
  const warnings = [...plan.warnings];
  if (skippedExisting) warnings.push(`${skippedExisting} رابطه از پیش در سامانه ثبت بود؛ دوباره افزوده نمی‌شود.`);

  return {
    newEmployees: plan.drafts,
    updatedEmployees: plan.updated,
    newRelationships,
    conflicts: plan.conflicts,
    warnings,
  };
}

async function loadExistingRelKeys(): Promise<Set<string>> {
  const rows = await getDb()
    .select({ evaluatorId: relationships.evaluatorId, targetId: relationships.targetId, type: relationships.type })
    .from(relationships);
  return new Set(rows.map((r) => `${r.evaluatorId}|${r.targetId}|${r.type}`));
}

/** مرحلهٔ ۲: پیش‌نمایش کامل، بدون هیچ نوشتنی در دیتابیس */
export async function previewExcelImport(buffer: Buffer, fileName: string, mapping: ColumnMapping): Promise<ExcelImportPreview> {
  if (buffer.byteLength > EXCEL_MAX_BYTES) throw new ApiError('حجم فایل بیش از حد مجاز (۱۰ مگابایت) است.', 413);
  const rows = await readRows(buffer, fileName);
  const plan = await buildPlan(rows, mapping);
  const existingRelKeys = await loadExistingRelKeys();
  return toPreview(plan, existingRelKeys);
}

export interface ExcelCommitSummary extends ExcelImportPreview {
  createdEmployees: number;
  changedEmployees: number;
  createdRelationships: number;
  batchId: string;
}

/**
 * مرحلهٔ ۳: پردازش را (روی وضعیت تازهٔ دیتابیس) دوباره می‌سازد و اعمال می‌کند.
 * هرگز داده‌ای حذف نمی‌شود؛ فقط insert/update — و به لطف تطبیق در buildPlan،
 * اجرای دوباره روی همان فایل چیزی تکراری نمی‌سازد (Idempotent).
 */
export async function commitExcelImport(
  buffer: Buffer,
  fileName: string,
  mapping: ColumnMapping,
  actorId: string,
): Promise<ExcelCommitSummary> {
  if (buffer.byteLength > EXCEL_MAX_BYTES) throw new ApiError('حجم فایل بیش از حد مجاز (۱۰ مگابایت) است.', 413);
  const rows = await readRows(buffer, fileName);
  const plan = await buildPlan(rows, mapping);

  // ۱) واحدهای سازمانی تازه را می‌سازیم (نام یکتاست؛ onConflictDoNothing برای Idempotency)
  const unitIdByName = new Map(plan.orgUnitByName);
  const toCreateUnits = Array.from(unitIdByName.entries()).filter(([, id]) => id === null).map(([name]) => name);
  for (const rawName of new Set(plan.drafts.map((d) => d.orgUnitName).concat(plan.updated.flatMap((u) => (u.changes.orgUnit ? [u.changes.orgUnit.to] : []))).filter((n): n is string => !!n))) {
    if (unitIdByName.get(normText(rawName))) continue;
    if (!toCreateUnits.includes(rawName)) toCreateUnits.push(rawName);
  }
  for (const name of toCreateUnits) {
    const key = normText(name);
    if (unitIdByName.get(key)) continue;
    const [created] = await getDb()
      .insert(orgUnits)
      .values({ name })
      .onConflictDoNothing({ target: orgUnits.name })
      .returning({ id: orgUnits.id });
    if (created) {
      unitIdByName.set(key, created.id);
    } else {
      const [existing] = await getDb().select({ id: orgUnits.id }).from(orgUnits).where(eq(orgUnits.name, name));
      if (existing) unitIdByName.set(key, existing.id);
    }
  }

  // ۲) کارمندان تازه
  const draftIds: (string | null)[] = new Array(plan.drafts.length).fill(null);
  for (let i = 0; i < plan.drafts.length; i++) {
    const d = plan.drafts[i];
    const orgUnitId = d.orgUnitName ? unitIdByName.get(normText(d.orgUnitName)) || null : null;
    const [created] = await getDb()
      .insert(employees)
      .values({
        fullName: d.fullName,
        normalizedName: normText(d.fullName),
        personnelCode: d.personnelCode,
        orgUnitId,
        position: d.position,
        active: true,
      })
      .returning({ id: employees.id });
    draftIds[i] = created.id;
  }

  // ۳) کارمندان موجود را به‌روزرسانی می‌کنیم (فقط فیلدهایی که واقعاً تغییر کرده‌اند)
  let changedEmployees = 0;
  for (const u of plan.updated) {
    if (!Object.keys(u.changes).length) continue;
    const patch: Partial<typeof employees.$inferInsert> = { updatedAt: new Date() };
    const aliasAdditions: string[] = [];
    if (u.changes.fullName) {
      patch.fullName = u.changes.fullName.to!;
      patch.normalizedName = normText(u.changes.fullName.to!);
      // املای قبلی به‌عنوان alias نگه داشته می‌شود تا Importهای بعدی هم آن را بشناسند
      if (u.changes.fullName.from) aliasAdditions.push(u.changes.fullName.from);
    }
    if (u.changes.personnelCode) patch.personnelCode = u.changes.personnelCode.to;
    if (u.changes.position) patch.position = u.changes.position.to;
    if (u.changes.orgUnit) {
      const name = u.changes.orgUnit.to;
      patch.orgUnitId = name ? unitIdByName.get(normText(name)) || null : null;
    }
    if (aliasAdditions.length) {
      const [row] = await getDb().select({ aliases: employees.aliases }).from(employees).where(eq(employees.id, u.employeeId));
      const merged = Array.from(new Set([...(row?.aliases || []), ...aliasAdditions]));
      patch.aliases = merged;
    }
    await getDb().update(employees).set(patch).where(eq(employees.id, u.employeeId));
    changedEmployees++;
  }

  // ۴) روابط — پیش از درج، فهرست روابط از پیش موجود را برای گزارش نهایی می‌خوانیم
  const existingRelKeysBefore = await loadExistingRelKeys();
  const preview = toPreview(plan, existingRelKeysBefore);

  // با onConflictDoNothing درج می‌شود تا هم idempotent و هم امن باشد
  const resolveId = (ref: PersonRef): string => (ref.kind === 'existing' ? ref.id : (draftIds[ref.draftIndex] as string));
  let createdRelationships = 0;
  for (const spec of plan.relationSpecs) {
    const evaluatorId = resolveId(spec.evaluator);
    const targetId = resolveId(spec.target);
    const [created] = await getDb()
      .insert(relationships)
      .values({ evaluatorId, targetId, type: spec.type })
      .onConflictDoNothing({ target: [relationships.evaluatorId, relationships.targetId, relationships.type] })
      .returning({ id: relationships.id });
    if (created) createdRelationships++;
  }

  const summaryForBatch = {
    newEmployees: preview.newEmployees.length,
    updatedEmployees: preview.updatedEmployees.length,
    newRelationships: preview.newRelationships.length,
    createdEmployees: plan.drafts.length,
    changedEmployees,
    createdRelationships,
    conflicts: preview.conflicts.length,
    fileName,
  };

  const [batch] = await getDb()
    .insert(importBatches)
    .values({
      kind: 'EXCEL',
      fileName,
      status: plan.conflicts.length ? 'PARTIAL' : 'SUCCESS',
      summary: { ...summaryForBatch, conflicts: preview.conflicts, warnings: preview.warnings },
      createdById: actorId,
    })
    .returning({ id: importBatches.id });

  return {
    ...preview,
    createdEmployees: plan.drafts.length,
    changedEmployees,
    createdRelationships,
    batchId: batch.id,
  };
}
