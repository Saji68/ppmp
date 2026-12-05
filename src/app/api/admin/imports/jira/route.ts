import { z } from 'zod';
import { ApiError, clientIp, handler, ok, requireApiWriter } from '@/lib/api';
import { audit } from '@/lib/audit';
import { JIRA_MAX_BYTES, commitJiraImport, previewJiraImport } from '@/lib/importers/jira';

const ALLOWED_TYPES = new Set(['text/html', 'application/xhtml+xml', 'text/plain', '']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const overridesSchema = z.record(z.string(), z.string().uuid());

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

async function extractHtml(form: FormData): Promise<{ html: string; fileName: string }> {
  const file = form.get('file');
  if (!(file instanceof File)) throw new ApiError('فایلی برای ورود انتخاب نشده است.', 400);
  const nameOk = /\.html?$/i.test(file.name);
  if (!ALLOWED_TYPES.has(file.type) && !nameOk) {
    throw new ApiError('نوع فایل پشتیبانی نمی‌شود؛ خروجی HTML گزارش Jira را بارگذاری کنید.', 415);
  }
  if (file.size > JIRA_MAX_BYTES) {
    throw new ApiError('حجم فایل بیش از حد مجاز (۱۰ مگابایت) است.', 413);
  }
  const html = Buffer.from(await file.arrayBuffer()).toString('utf-8');
  return { html, fileName: file.name };
}

function extractOverrides(form: FormData): Record<string, string> {
  const raw = form.get('overrides');
  if (typeof raw !== 'string' || !raw.trim()) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ApiError('نگاشت نام‌های تطبیق‌نخورده معتبر نیست.', 400);
  }
  return overridesSchema.parse(parsed);
}

/**
 * POST /api/admin/imports/jira?step=preview|commit
 * فرم شامل: file (HTML خروجی Jira)، cycleId (دورهٔ مقصد)، overrides (اختیاری،
 * JSON نگاشت «نام لاتین → شناسهٔ کارمند» برای نام‌های تطبیق‌نخورده).
 */
export const POST = handler(async (req) => {
  const user = await requireApiWriter(req);
  const step = new URL(req.url).searchParams.get('step');
  if (step !== 'preview' && step !== 'commit') {
    throw new ApiError('پارامتر step باید preview یا commit باشد.', 400);
  }

  const form = await readMultipart(req);
  const { html, fileName } = await extractHtml(form);
  const cycleId = String(form.get('cycleId') || '');
  if (!UUID_RE.test(cycleId)) throw new ApiError('دورهٔ مقصد را انتخاب کنید.', 422);
  const overrides = extractOverrides(form);

  if (step === 'preview') {
    const preview = await previewJiraImport(html, cycleId, overrides);
    return ok(preview);
  }

  const summary = await commitJiraImport(html, cycleId, overrides, fileName, user.id);
  await audit({
    actorId: user.id,
    action: 'IMPORT_JIRA_COMMIT',
    entity: 'ImportBatch',
    entityId: summary.batchId,
    meta: { fileName, cycleId, committed: summary.committed, duplicates: summary.duplicates, failed: summary.failed },
    ip: clientIp(req),
  });
  return ok(summary);
});
