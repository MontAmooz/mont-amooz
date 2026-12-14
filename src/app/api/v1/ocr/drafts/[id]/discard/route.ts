// /api/v1/ocr/drafts/[id]/discard — POST (author only): the draft is never
// needed again. The job and its pages stay; only the review surface is closed.
// P31.5. Design: docs/research/p31-ocr-pipeline-design.md §5.6.
import { db } from "@/lib/db";
import { fail, ok, requireUser, unauthorized } from "@/lib/server/http";
import { canMutateOcrDraft, isOcrDraftReady } from "@/lib/server/ocr-drafts";
import { failCode } from "@/lib/server/ocr-jobs";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) return unauthorized();

  const { id } = await params;
  const draft = await db.ocrDraft.findUnique({
    where: { id },
    select: {
      id: true,
      markdown: true,
      partial: true,
      status: true,
      job: { select: { requestedById: true, status: true } },
    },
  });
  if (!draft) return fail("پیش‌نویس پیدا نشد", 404);
  if (!canMutateOcrDraft(user, draft)) {
    return fail("فقط نویسندهٔ جزوه می‌تواند پیش‌نویس را کنار بگذارد", 403);
  }
  if (!isOcrDraftReady(draft.job.status, draft)) {
    return failCode("پیش‌نویس هنوز آماده نیست", 409, "DRAFT_NOT_READY");
  }

  // CAS on the status: an apply that won meanwhile is never overwritten.
  const cas = await db.ocrDraft.updateMany({
    where: { id, status: "DRAFT" },
    data: { status: "DISCARDED" },
  });
  if (cas.count === 0) {
    const current = await db.ocrDraft.findUnique({
      where: { id },
      select: { status: true, appliedVersionId: true },
    });
    return failCode(
      current?.status === "APPLIED"
        ? "این پیش‌نویس اعمال شده و قابل کنارگذاشتن نیست"
        : "این پیش‌نویس دیگر قابل کنارگذاشتن نیست",
      409,
      current?.status === "APPLIED" ? "ALREADY_APPLIED" : "DRAFT_NOT_DRAFT",
      current?.appliedVersionId ? { appliedVersionId: current.appliedVersionId } : {}
    );
  }

  return ok({ status: "DISCARDED" });
}
