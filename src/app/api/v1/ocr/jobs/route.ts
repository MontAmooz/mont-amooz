// /api/v1/ocr/jobs — POST (create from an owned attachment or upload) + GET (list)
// P31.2: jobs stay QUEUED here; the worker (P31.3) claims them later.
// Design: docs/research/p31-ocr-pipeline-design.md §5.1/§5.2.
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { fail, ok, readJson, requireUser, unauthorized } from "@/lib/server/http";
import {
  ActiveOcrJobError,
  OcrUploadConsumedError,
  assertNoActiveOcrJob,
  checkOcrJobRateLimit,
  failCode,
  isOcrAttachmentContentType,
  isOcrImageContentType,
  parseCreateOcrJobInput,
  parseOcrJobListQuery,
  toOcrJobListItem,
} from "@/lib/server/ocr-jobs";

/** The create response shape (design §5.2). */
function created(
  job: {
    id: string;
    status: string;
    progress: number;
    pagesTotal: number | null;
    createdAt: Date;
  },
  draftId: string
) {
  return ok(
    {
      id: job.id,
      status: job.status,
      progress: job.progress,
      pagesTotal: job.pagesTotal,
      draftId,
      createdAt: job.createdAt.toISOString(),
    },
    201
  );
}

export async function POST(req: Request) {
  const user = await requireUser();
  if (!user) return unauthorized();

  const body = await readJson(req);
  if (!body) return fail("داده‌های ارسالی نامعتبر است");

  const input = parseCreateOcrJobInput(body);
  if ("error" in input) return fail(input.error);

  const limited = await checkOcrJobRateLimit(user.id);
  if (limited) return limited;

  if (input.sourceType === "ATTACHMENT") {
    const attachment = await db.pamphletAttachment.findUnique({
      where: { id: input.attachmentId },
      select: {
        id: true,
        pamphletId: true,
        versionId: true,
        contentType: true,
        pamphlet: { select: { authorId: true } },
      },
    });
    if (!attachment) return fail("پیوست پیدا نشد", 404);
    if (attachment.pamphlet.authorId !== user.id)
      return fail("فقط نویسندهٔ جزوه می‌تواند تبدیل را شروع کند", 403);
    if (!isOcrAttachmentContentType(attachment.contentType))
      return fail("این نوع فایل برای تبدیل پشتیبانی نمی‌شود", 415);

    try {
      const result = await db.$transaction(async (tx) => {
        await assertNoActiveOcrJob(tx, {
          attachmentId: attachment.id,
          requestedById: user.id,
        });
        const latest = await tx.pamphletVersion.findFirst({
          where: { pamphletId: attachment.pamphletId },
          orderBy: { versionNumber: "desc" },
          select: { id: true, versionNumber: true },
        });
        const job = await tx.ocrJob.create({
          data: {
            sourceType: "ATTACHMENT",
            attachmentId: attachment.id,
            pamphletId: attachment.pamphletId,
            requestedById: user.id,
          },
          select: { id: true, status: true, progress: true, pagesTotal: true, createdAt: true },
        });
        const draft = await tx.ocrDraft.create({
          data: {
            jobId: job.id,
            pamphletId: attachment.pamphletId,
            baseVersionId: latest?.id ?? null,
            baseVersionNumber: latest?.versionNumber ?? null,
            sourceVersionId: attachment.versionId,
          },
          select: { id: true },
        });
        return { job, draftId: draft.id };
      });
      return created(result.job, result.draftId);
    } catch (e) {
      if (e instanceof ActiveOcrJobError)
        return failCode("یک تبدیل دیگر در جریان است", 409, "JOB_ACTIVE", {
          activeJobId: e.activeJobId,
        });
      throw e;
    }
  }

  // Direct image upload source (P31.7 schema, wired here): ownership comes from
  // the OcrUpload row, never from knowing the storage key (design §8).
  const upload = await db.ocrUpload.findUnique({
    where: { id: input.uploadId },
    select: {
      id: true,
      userId: true,
      storageKey: true,
      contentType: true,
      consumedByJobId: true,
    },
  });
  if (!upload) return fail("بارگذاری پیدا نشد", 404);
  if (upload.userId !== user.id) return fail("این بارگذاری متعلق به شما نیست", 403);

  const pamphlet = await db.pamphlet.findUnique({
    where: { id: input.pamphletId },
    select: { id: true, authorId: true },
  });
  if (!pamphlet) return fail("جزوه پیدا نشد", 404);
  if (pamphlet.authorId !== user.id)
    return fail("فقط نویسندهٔ جزوه می‌تواند تبدیل را شروع کند", 403);
  if (!isOcrImageContentType(upload.contentType))
    return fail("این نوع فایل برای تبدیل پشتیبانی نمی‌شود", 415);
  if (upload.consumedByJobId)
    return failCode("این بارگذاری قبلاً مصرف شده است", 409, "UPLOAD_CONSUMED", {
      activeJobId: upload.consumedByJobId,
    });

  try {
    const result = await db.$transaction(async (tx) => {
      await assertNoActiveOcrJob(tx, { requestedById: user.id });
      const latest = await tx.pamphletVersion.findFirst({
        where: { pamphletId: pamphlet.id },
        orderBy: { versionNumber: "desc" },
        select: { id: true, versionNumber: true },
      });
      const job = await tx.ocrJob.create({
        data: {
          sourceType: "UPLOAD",
          storageKey: upload.storageKey,
          pamphletId: pamphlet.id,
          requestedById: user.id,
        },
        select: { id: true, status: true, progress: true, pagesTotal: true, createdAt: true },
      });
      const claimed = await tx.ocrUpload.updateMany({
        where: { id: upload.id, userId: user.id, consumedByJobId: null },
        data: { consumedByJobId: job.id },
      });
      if (claimed.count === 0) throw new OcrUploadConsumedError(upload.consumedByJobId ?? "");
      const draft = await tx.ocrDraft.create({
        data: {
          jobId: job.id,
          pamphletId: pamphlet.id,
          baseVersionId: latest?.id ?? null,
          baseVersionNumber: latest?.versionNumber ?? null,
        },
        select: { id: true },
      });
      return { job, draftId: draft.id };
    });
    return created(result.job, result.draftId);
  } catch (e) {
    if (e instanceof ActiveOcrJobError)
      return failCode("یک تبدیل دیگر در جریان است", 409, "JOB_ACTIVE", {
        activeJobId: e.activeJobId,
      });
    if (e instanceof OcrUploadConsumedError)
      return failCode("این بارگذاری قبلاً مصرف شده است", 409, "UPLOAD_CONSUMED", {
        activeJobId: e.activeJobId,
      });
    throw e;
  }
}

export async function GET(req: Request) {
  const user = await requireUser();
  if (!user) return unauthorized();

  const query = parseOcrJobListQuery(new URL(req.url));
  if ("error" in query) return fail(query.error);

  // Admin GETs bypass the ownership filter but never the mutation checks;
  // a pamphletId filter is intersected with ownership unless admin (§5.1).
  const where: Prisma.OcrJobWhereInput = {
    ...(user.isAdmin ? {} : { requestedById: user.id }),
    ...(query.pamphletId ? { pamphletId: query.pamphletId } : {}),
    ...(query.status ? { status: query.status } : {}),
  };

  const [rows, total] = await Promise.all([
    db.ocrJob.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      include: {
        draft: { select: { id: true, status: true } },
        pamphlet: { select: { title: true } },
      },
    }),
    db.ocrJob.count({ where }),
  ]);

  return ok({
    items: rows.map(toOcrJobListItem),
    total,
    page: query.page,
    pageSize: query.pageSize,
  });
}
