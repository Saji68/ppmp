import { z } from 'zod';
import { ApiError, clientIp, handler, ok, requireApiWriter } from '@/lib/api';
import { audit } from '@/lib/audit';
import {
  EXCEL_MAX_BYTES,
  commitExcelImport,
  inspectExcelFile,
  previewExcelImport,
  type ColumnMapping,
} from '@/lib/importers/excel';

/** انواع محتوایی که برای فایل اکسل/CSV پذیرفته می‌شوند */
const ALLOWED_TYPES = new Set([
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/csv',
  'application/csv',
  'text/plain',
  '',
]);

const columnRoleSchema = z.enum(['fullName', 'personnelCode', 'orgUnit', 'position', 'manager', 'stakeholder']).nullable();
const mappingSchema: z.ZodType<ColumnMapping> = z.object({
  headerRowIndex: z.number().int().min(0),
  columns: z.array(z.object({ index: z.number().int().min(0), role: columnRoleSchema })),
});

async function readMultipart(req: Request): Promise<FormData> {
  const ct = req.headers.get('content-type') || '';
  if (!ct.includes('multipart/form-data')) {
    throw new ApiError('درخواست باید به‌صورت multipart/form-data و همراه با فایل ارسال شود.', 400);
  }
  try {
    return await req.formData();
  } catch {
    throw new ApiError('خواندن فایل ارسالی ممکن نشد.', 400);
  }
}

async function extractFile(form: FormData): Promise<{ buffer: Buffer; fileName: string }> {
  const file = form.get('file');
  if (!(file instanceof File)) throw new ApiError('فایلی برای ورود انتخاب نشده است.', 400);
  const nameOk = /\.(xlsx|xls|csv)$/i.test(file.name);
  if (!ALLOWED_TYPES.has(file.type) && !nameOk) {
    throw new ApiError('نوع فایل پشتیبانی نمی‌شود؛ فقط فایل xlsx، xls یا csv را بارگذاری کنید.', 415);
  }
  if (file.size > EXCEL_MAX_BYTES) {
    throw new ApiError('حجم فایل بیش از حد مجاز (۱۰ مگابایت) است.', 413);
  }
  const buffer = Buffer.from(await file.arrayBuffer());
  return { buffer, fileName: file.name };
}

function extractMapping(form: FormData): ColumnMapping {
  const raw = form.get('mapping');
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new ApiError('نگاشت ستون‌ها ارسال نشده است.', 400);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ApiError('نگاشت ستون‌ها معتبر نیست.', 400);
  }
  return mappingSchema.parse(parsed);
}

/**
 * POST /api/admin/imports/excel?step=inspect|preview|commit
 * سه مرحله همیشه از یک فایل تازه‌بارگذاری‌شده شروع می‌شوند (نه از حالت ذخیره‌شدهٔ
 * سرور) تا هیچ‌گاه بین مرورگر و سرور از فایل قدیمی/ناسازگار استفاده نشود.
 */
export const POST = handler(async (req) => {
  const user = await requireApiWriter(req);
  const step = new URL(req.url).searchParams.get('step');
  if (step !== 'inspect' && step !== 'preview' && step !== 'commit') {
    throw new ApiError('پارامتر step باید یکی از inspect، preview یا commit باشد.', 400);
  }

  const form = await readMultipart(req);
  const { buffer, fileName } = await extractFile(form);

  if (step === 'inspect') {
    const result = await inspectExcelFile(buffer, fileName);
    return ok(result);
  }

  const mapping = extractMapping(form);

  if (step === 'preview') {
    const preview = await previewExcelImport(buffer, fileName, mapping);
    return ok(preview);
  }

  const summary = await commitExcelImport(buffer, fileName, mapping, user.id);
  await audit({
    actorId: user.id,
    action: 'IMPORT_EXCEL_COMMIT',
    entity: 'ImportBatch',
    entityId: summary.batchId,
    meta: {
      fileName,
      createdEmployees: summary.createdEmployees,
      changedEmployees: summary.changedEmployees,
      createdRelationships: summary.createdRelationships,
      conflicts: summary.conflicts.length,
    },
    ip: clientIp(req),
  });
  return ok(summary);
});
