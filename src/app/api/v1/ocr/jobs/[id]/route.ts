// /api/v1/ocr/jobs/[id] — GET (poll; author or admin read-only) + DELETE (author).
// P31.2. Design: docs/research/p31-ocr-pipeline-design.md §5.3/§5.4.
import { db } from "@/lib/db";
import { fail, ok, requireUser, unauthorized } from "@/lib/server/http";
import {
  canMutateOcrJob,
  canViewOcrJob,
  failCode,
  isActiveOcrJobStatus,
  toOcrJobSummary,
} from "@/lib/server/ocr-jobs";

const NOT_FOUND = "کار تبدیل پیدا نشد";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) return unauthorized();

  const { id } = await params;
  const job = await db.ocrJob.findUnique({
    where: { id },
    include: { draft: { select: { id: true } } },
  });
  // 404 for not found AND not visible: never leak another author's job.
  if (!job || !canViewOcrJob(user, job)) return fail(NOT_FOUND, 404);

  return ok(toOcrJobSummary(job));
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) return unauthorized();

  const { id } = await params;
  // Checks + delete in one transaction: a terminal job's non-applied draft
  // goes with it (cascade), an applied draft is provenance and must stay.
  const outcome = await db.$transaction(async (tx) => {
    const job = await tx.ocrJob.findUnique({
      where: { id },
      select: {
        id: true,
        requestedById: true,
        status: true,
        draft: { select: { status: true } },
      },
    });
    if (!job) return "NOT_FOUND" as const;
    if (!canMutateOcrJob(user, job)) return "FORBIDDEN" as const;
    if (isActiveOcrJobStatus(job.status)) return "ACTIVE" as const;
    if (job.draft?.status === "APPLIED") return "APPLIED" as const;
    await tx.ocrJob.delete({ where: { id } });
    return "DELETED" as const;
  });

  if (outcome === "NOT_FOUND") return fail(NOT_FOUND, 404);
  if (outcome === "FORBIDDEN")
    return fail("فقط درخواست‌دهنده می‌تواند این تبدیل را حذف کند", 403);
  if (outcome === "ACTIVE")
    return failCode("تبدیل در جریان است و قابل حذف نیست", 409, "JOB_ACTIVE", {
      activeJobId: id,
    });
  if (outcome === "APPLIED")
    return failCode("پیش‌نویس اعمال‌شده قابل حذف نیست", 409, "DRAFT_APPLIED");
  return ok({ deleted: true });
}
