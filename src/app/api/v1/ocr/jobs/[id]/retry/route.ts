// /api/v1/ocr/jobs/[id]/retry — POST (author only; FAILED/CANCELLED, unedited draft).
// P31.2. Design: docs/research/p31-ocr-pipeline-design.md §5.4.
import { db } from "@/lib/db";
import { fail, ok, requireUser, unauthorized } from "@/lib/server/http";
import { canMutateOcrJob, failCode } from "@/lib/server/ocr-jobs";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) return unauthorized();

  const { id } = await params;
  const job = await db.ocrJob.findUnique({
    where: { id },
    select: {
      id: true,
      requestedById: true,
      status: true,
      draft: { select: { status: true, revision: true } },
    },
  });
  if (!job) return fail("کار تبدیل پیدا نشد", 404);
  if (!canMutateOcrJob(user, job))
    return fail("فقط درخواست‌دهنده می‌تواند این تبدیل را تکرار کند", 403);

  if (job.status !== "FAILED" && job.status !== "CANCELLED")
    return failCode("فقط تبدیل‌های ناموفق یا لغوشده قابل تکرار هستند", 409, "JOB_NOT_RETRYABLE");
  // A retry must never clobber reviewed edits or applied provenance.
  if (job.draft?.status === "APPLIED")
    return failCode("پیش‌نویس اعمال‌شده قابل تکرار نیست", 409, "DRAFT_APPLIED");
  if ((job.draft?.revision ?? 0) > 0)
    return failCode("پیش‌نویس ویرایش شده است و تکرار آن مجاز نیست", 409, "DRAFT_EDITED");

  const requeued = await db.ocrJob.updateMany({
    where: { id, status: { in: ["FAILED", "CANCELLED"] } },
    data: {
      status: "QUEUED",
      attempts: 0, // a manual retry gets the full attempt budget again
      nextAttemptAt: new Date(),
      workerId: null,
      leaseToken: null,
      leaseExpiresAt: null,
      cancelRequestedAt: null,
      startedAt: null,
      finishedAt: null,
      // errorCode/errorMessage stay until the next claim clears them (§5.4)
    },
  });
  if (requeued.count === 0)
    return failCode("این تبدیل قابل تکرار نیست", 409, "JOB_NOT_RETRYABLE");

  return ok({ status: "QUEUED" });
}
