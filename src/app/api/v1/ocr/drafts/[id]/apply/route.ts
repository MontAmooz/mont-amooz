// /api/v1/ocr/drafts/[id]/apply — POST (author only): explicit confirmation
// that turns the reviewed draft into a new PamphletVersion. The base version
// comes from the draft row, never from the client. P31.5.
// Design: docs/research/p31-ocr-pipeline-design.md §5.6 and §6.1.
import { PAMPHLET_CONTENT_MIN_LENGTH } from "@/lib/constants";
import { db } from "@/lib/db";
import { fail, ok, readJson, requireUser, unauthorized } from "@/lib/server/http";
import {
  applyFailureResponse,
  applyOcrDraft,
  canMutateOcrDraft,
  checkOcrApplyRateLimit,
  classifyApplyFailure,
  isOcrDraftReady,
  parseExpectedRevision,
} from "@/lib/server/ocr-drafts";
import { failCode } from "@/lib/server/ocr-jobs";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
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
      warningCount: true,
      job: { select: { requestedById: true, status: true } },
    },
  });
  if (!draft) return fail("پیش‌نویس پیدا نشد", 404);
  if (!canMutateOcrDraft(user, draft)) {
    return fail("فقط نویسندهٔ جزوه می‌تواند پیش‌نویس را اعمال کند", 403);
  }
  if (!isOcrDraftReady(draft.job.status, draft)) {
    return failCode("پیش‌نویس هنوز آماده نیست", 409, "DRAFT_NOT_READY");
  }

  // Pre-checks are fast errors outside the transaction (design §6.1).
  const expectedRevision = parseExpectedRevision(body.expectedRevision);
  if (expectedRevision === null) return fail("expectedRevision باید عدد صحیح باشد");
  if (body.confirm !== true) return fail("تأیید صریح اعمال نسخه الزامی است");
  const changeSummary = typeof body.changeSummary === "string" ? body.changeSummary.trim() : "";
  if (changeSummary.length > 200) return fail("خلاصهٔ تغییرات حداکثر ۲۰۰ نویسه است");
  if (draft.markdown.trim().length < PAMPHLET_CONTENT_MIN_LENGTH) {
    return fail("محتوای پیش‌نویس باید حداقل ۳۰ نویسه باشد");
  }
  if (draft.warningCount > 0 && body.acknowledgedWarnings !== true) {
    return failCode("هشدارهای پیش‌نویس تأیید نشده‌اند", 400, "WARNINGS_NOT_ACKNOWLEDGED");
  }

  const limited = await checkOcrApplyRateLimit(user.id);
  if (limited) return limited;

  try {
    const result = await applyOcrDraft({
      draftId: id,
      expectedRevision,
      changeSummary,
      userId: user.id,
    });
    return ok(
      { versionId: result.versionId, versionNumber: result.versionNumber, draftStatus: "APPLIED" },
      201
    );
  } catch (e) {
    const mapped = classifyApplyFailure(e);
    if (mapped) return applyFailureResponse(mapped);
    throw e;
  }
}
