// /api/v1/ocr/drafts/[id] — GET (author or admin read-only) + PATCH (author,
// optimistic CAS on status DRAFT + revision).
// P31.5. Design: docs/research/p31-ocr-pipeline-design.md §5.5.
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { fail, ok, readJson, requireUser, unauthorized } from "@/lib/server/http";
import {
  canMutateOcrDraft,
  getOcrDraftDetailForReview,
  isOcrDraftReady,
  parseExpectedRevision,
  parseMarkdownInput,
  parsePageStateInput,
} from "@/lib/server/ocr-drafts";
import { failCode } from "@/lib/server/ocr-jobs";

const NOT_FOUND = "پیش‌نویس پیدا نشد";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) return unauthorized();

  const { id } = await params;
  const loaded = await getOcrDraftDetailForReview(id);
  // 404 for not found AND not visible: never leak another author's draft.
  if (!loaded || (!user.isAdmin && loaded.requestedById !== user.id)) {
    return fail(NOT_FOUND, 404);
  }
  return ok(loaded.detail);
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) return unauthorized();

  const { id } = await params;
  const body = await readJson(req);
  if (!body) return fail("داده‌های ارسالی نامعتبر است");

  const draft = await db.ocrDraft.findUnique({
    where: { id },
    select: {
      id: true,
      markdown: true,
      partial: true,
      status: true,
      job: {
        select: {
          requestedById: true,
          status: true,
          pages: { select: { pageNumber: true } },
        },
      },
    },
  });
  if (!draft) return fail(NOT_FOUND, 404);
  // Admins are read-only: they can GET a draft but never edit it.
  if (!canMutateOcrDraft(user, draft)) {
    return fail("فقط نویسندهٔ جزوه می‌تواند پیش‌نویس را ویرایش کند", 403);
  }
  if (!isOcrDraftReady(draft.job.status, draft)) {
    return failCode("پیش‌نویس هنوز آماده نیست", 409, "DRAFT_NOT_READY");
  }

  // Prisma treats `undefined` as "no condition": a missing/non-integer
  // expectedRevision would turn the CAS into an unconditional write.
  const expectedRevision = parseExpectedRevision(body.expectedRevision);
  if (expectedRevision === null) return fail("expectedRevision باید عدد صحیح باشد");

  // Unchecked input: updateMany cannot set the editedBy relation, only its FK.
  const data: Prisma.OcrDraftUncheckedUpdateManyInput = {
    revision: { increment: 1 },
    editedById: user.id,
  };
  if (body.markdown !== undefined) {
    const markdown = parseMarkdownInput(body.markdown);
    if ("error" in markdown) return fail(markdown.error);
    data.markdown = markdown.markdown;
  }
  if (body.pageState !== undefined) {
    const pageNumbers = new Set(draft.job.pages.map((page) => page.pageNumber));
    const pageState = parsePageStateInput(body.pageState, pageNumbers);
    if ("error" in pageState) return fail(pageState.error);
    data.pageState = pageState.pageState;
  }
  if (body.markdown === undefined && body.pageState === undefined) {
    return fail("چیزی برای به‌روزرسانی ارسال نشده است");
  }

  // Single compare-and-set, never read-then-write.
  const cas = await db.ocrDraft.updateMany({
    where: { id, status: "DRAFT", revision: expectedRevision },
    data,
  });
  if (cas.count === 0) {
    // Re-read only to fill the error body with the real current state.
    const current = await db.ocrDraft.findUnique({
      where: { id },
      select: { revision: true, status: true },
    });
    return failCode("پیش‌نویس هم‌زمان تغییر کرده است", 409, "REVISION_CONFLICT", {
      currentRevision: current?.revision ?? null,
      currentStatus: current?.status ?? null,
    });
  }

  const loaded = await getOcrDraftDetailForReview(id);
  if (!loaded) return fail(NOT_FOUND, 404);
  return ok(loaded.detail);
}
