// /api/v1/ocr/drafts/[id]/pages/[pageNumber] — GET one page's immutable
// engine blocks plus the current review state for it (author or admin
// read-only). P31.5. Design: docs/research/p31-ocr-pipeline-design.md §5.5.
import { db } from "@/lib/db";
import { parseDraftPageState, parseOcrBlocks, parseOcrWarnings } from "@/lib/ocr/assemble";
import { fail, ok, requireUser, unauthorized } from "@/lib/server/http";
import { canViewOcrDraft } from "@/lib/server/ocr-drafts";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string; pageNumber: string }> }
) {
  const user = await requireUser();
  if (!user) return unauthorized();

  const { id, pageNumber: rawPageNumber } = await params;
  const draft = await db.ocrDraft.findUnique({
    where: { id },
    select: {
      id: true,
      jobId: true,
      pageState: true,
      job: { select: { requestedById: true } },
    },
  });
  // 404 for not found AND not visible (no existence leak).
  if (!draft || !canViewOcrDraft(user, draft)) return fail("پیش‌نویس پیدا نشد", 404);

  // Strict digits only: Number("1e2") would silently mean page 100.
  if (!/^[1-9]\d*$/.test(rawPageNumber)) return fail("شمارهٔ صفحه نامعتبر است");
  const pageNumber = Number(rawPageNumber);

  const page = await db.ocrPage.findUnique({
    where: { jobId_pageNumber: { jobId: draft.jobId, pageNumber } },
  });
  if (!page) return fail("صفحه پیدا نشد", 404);

  const state = parseDraftPageState(draft.pageState)[String(pageNumber)] ?? {
    accepted: [],
    rejected: [],
  };

  return ok({
    pageNumber,
    confidence: page.confidence,
    warnings: parseOcrWarnings(page.warnings),
    state,
    blocks: parseOcrBlocks(page.blocks),
  });
}
