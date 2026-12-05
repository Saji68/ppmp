import { z } from 'zod';
import { handler, parseQuery, requireApiUser } from '@/lib/api';
import { EXPORT_FILE_LABEL, buildExportWorkbook } from '@/lib/exporters/xlsx';

const querySchema = z.object({
  kind: z.enum(['evaluations', 'summary', 'reviewers', 'relationships', 'cycles']),
  cycle: z.string().uuid().optional(),
});

/** GET /api/admin/export?kind=evaluations|summary|reviewers|relationships|cycles&cycle=<id> */
export const GET = handler(async (req) => {
  await requireApiUser(req);
  const { kind, cycle } = parseQuery(req, querySchema);

  const wb = await buildExportWorkbook(kind, cycle);
  const buffer = await wb.xlsx.writeBuffer();

  const fileName = `${EXPORT_FILE_LABEL[kind]}.xlsx`;
  // نام فایل فارسی طبق RFC 5987 (filename* با UTF-8) به‌همراه یک نام ASCII برای
  // مرورگرهایی که filename* را نمی‌شناسند
  const disposition = `attachment; filename="export-${kind}.xlsx"; filename*=UTF-8''${encodeURIComponent(fileName)}`;

  return new Response(buffer as unknown as BodyInit, {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': disposition,
      'Cache-Control': 'no-store',
    },
  });
});
