// /api/v1/ocr/uploads — POST multipart direct image upload for OCR (P31.7).
// One image per job in v1 (design §2.2): PNG/JPEG/WebP, magic-byte checked,
// stored under the OCR inputs subdir, and bound to the uploader by an
// OcrUpload row (ownership never comes from knowing the storage key, §8).
// Design: docs/research/p31-ocr-pipeline-design.md §5.7/§5.8.
import { db } from "@/lib/db";
import { OCR_MAX_IMAGE_BYTES } from "@/lib/ocr/constants";
import type { OcrUploadSummary } from "@/lib/ocr/types";
import { fail, failRateLimit, ok, requireUser, unauthorized } from "@/lib/server/http";
import { isOcrImageContentType } from "@/lib/server/ocr-jobs";
import { checkRateLimit, RateLimitError } from "@/lib/server/rate-limit";
import { deleteFile, saveFile } from "@/lib/server/storage";

/** Design §5.8: 20 uploads per user per hour. */
const UPLOAD_RATE_LIMIT = { limit: 20, windowSec: 3600 } as const;

export async function POST(req: Request) {
  const user = await requireUser();
  if (!user) return unauthorized();

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail("داده‌های ارسالی نامعتبر است");
  }

  // The upload is authorized against a pamphlet the caller owns; the row
  // itself binds only the uploader (design §5.7).
  const pamphletId = form.get("pamphletId");
  if (typeof pamphletId !== "string" || !pamphletId.trim())
    return fail("pamphletId الزامی است");
  const pamphlet = await db.pamphlet.findUnique({
    where: { id: pamphletId.trim() },
    select: { id: true, authorId: true },
  });
  if (!pamphlet) return fail("جزوه پیدا نشد", 404);
  if (pamphlet.authorId !== user.id)
    return fail("فقط نویسندهٔ جزوه می‌تواند تصویر بارگذاری کند", 403);

  const file = form.get("file");
  if (!file || typeof file === "string") return fail("فایلی ارسال نشده است");

  const contentType = file.type || "";
  if (!isOcrImageContentType(contentType))
    return fail("این نوع فایل برای تبدیل پشتیبانی نمی‌شود", 415);
  if (file.size > OCR_MAX_IMAGE_BYTES) return fail("حجم تصویر حداکثر ۱۰ مگابایت است");
  if (file.size === 0) return fail("فایل خالی است");

  // Magic-byte cross-check (same pattern as attachments / step images): the
  // declared type alone can be spoofed.
  const buffer = Buffer.from(await file.arrayBuffer());
  const { fileTypeFromBuffer } = await import("file-type");
  const ft = await fileTypeFromBuffer(buffer);
  if (!ft || !isOcrImageContentType(ft.mime) || ft.mime !== contentType)
    return fail("نوع فایل تشخیص داده نشد", 415);

  try {
    await checkRateLimit(`ocr-upload:${user.id}`, UPLOAD_RATE_LIMIT.limit, UPLOAD_RATE_LIMIT.windowSec);
  } catch (e) {
    if (e instanceof RateLimitError) return failRateLimit(e);
    throw e;
  }

  const storageKey = await saveFile(buffer, ft.ext, "ocr-inputs");
  try {
    const upload = await db.ocrUpload.create({
      data: {
        userId: user.id,
        storageKey,
        fileName: file.name || `page.${ft.ext}`,
        contentType: ft.mime,
        sizeBytes: buffer.length,
      },
      select: { id: true, fileName: true, sizeBytes: true },
    });
    const body: OcrUploadSummary = {
      uploadId: upload.id,
      fileName: upload.fileName,
      sizeBytes: upload.sizeBytes,
    };
    return ok(body, 201);
  } catch (e) {
    // The row is the ownership record; a file without it is unreachable.
    // Remove it now: the retention sweep deletes rows and their files, not
    // stray files with no row.
    await deleteFile(storageKey, "ocr-inputs");
    throw e;
  }
}
