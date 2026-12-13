// /api/v1/ocr/jobs/[id]/source — GET original source bytes (author or admin).
// Session-authorized and inline; the attachment HMAC download route is
// hardwired to PamphletAttachment and is not reused. Design §5.1/§8.
import { db } from "@/lib/db";
import { fail, requireUser, unauthorized } from "@/lib/server/http";
import { canViewOcrJob, resolveOcrSource } from "@/lib/server/ocr-jobs";
import { readFile } from "@/lib/server/storage";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) return unauthorized();

  const { id } = await params;
  const job = await db.ocrJob.findUnique({
    where: { id },
    select: {
      id: true,
      requestedById: true,
      storageKey: true,
      attachment: { select: { storageKey: true, contentType: true, fileName: true } },
    },
  });
  if (!job || !canViewOcrJob(user, job)) return fail("کار تبدیل پیدا نشد", 404);

  const source = await resolveOcrSource(job);
  if (!source) return fail("فایل منبع پیدا نشد", 404);

  let buffer: Buffer;
  try {
    buffer = await readFile(source.storageKey, source.subdir);
  } catch {
    return fail("فایل منبع پیدا نشد", 404);
  }

  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": source.contentType,
      "Content-Length": String(buffer.length),
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(source.fileName)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
