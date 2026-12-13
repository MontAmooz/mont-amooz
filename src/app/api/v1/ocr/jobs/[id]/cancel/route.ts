// /api/v1/ocr/jobs/[id]/cancel — POST (author only, cooperative cancel).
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
    select: { id: true, requestedById: true, status: true },
  });
  if (!job) return fail("کار تبدیل پیدا نشد", 404);
  // Admins are read-only: they can view a job but never cancel it.
  if (!canMutateOcrJob(user, job))
    return fail("فقط درخواست‌دهنده می‌تواند این تبدیل را لغو کند", 403);

  if (job.status === "QUEUED") {
    const won = await db.ocrJob.updateMany({
      where: { id, status: "QUEUED" },
      data: { status: "CANCELLED", finishedAt: new Date() },
    });
    if (won.count === 1) return ok({ status: "CANCELLED" });
  }

  // A worker may have claimed the job between the read and the update above.
  const current = await db.ocrJob.findUnique({ where: { id }, select: { status: true } });
  if (current?.status === "RUNNING") {
    // Cooperative: the worker stops at the next page boundary.
    await db.ocrJob.updateMany({
      where: { id, status: "RUNNING", cancelRequestedAt: null },
      data: { cancelRequestedAt: new Date() },
    });
    return ok({ status: "RUNNING", cancelRequested: true }, 202);
  }

  return failCode("این تبدیل قابل لغو نیست", 409, "JOB_TERMINAL");
}
