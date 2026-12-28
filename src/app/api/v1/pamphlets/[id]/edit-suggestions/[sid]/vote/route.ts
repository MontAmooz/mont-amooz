// /api/v1/pamphlets/[id]/edit-suggestions/[sid]/vote — ENDORSE | OPPOSE
// یک رأی قابل‌ویرایش به‌ازای هر کاربر؛ نویسنده و پیشنهاددهنده رأی نمی‌دهند.
import { db } from "@/lib/db";
import { EditSuggestionError, voteEditSuggestion } from "@/lib/server/edit-suggestions";
import { fail, failRateLimit, ok, readJson, requireUser, unauthorized } from "@/lib/server/http";
import { RateLimitError } from "@/lib/server/rate-limit";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string; sid: string }> }
) {
  const { sid } = await params;
  const user = await requireUser();
  if (!user) return unauthorized();

  const body = await readJson(req);
  if (!body) return fail("داده‌های ارسالی نامعتبر است");
  if (body.value !== "ENDORSE" && body.value !== "OPPOSE") {
    return fail("رأی باید «ENDORSE» (موافق) یا «OPPOSE» (مخالف) باشد");
  }

  // the vote must belong to the pamphlet in the path
  const row = await db.pamphletEditSuggestion.findUnique({
    where: { id: sid },
    select: { pamphletId: true },
  });
  const { id } = await params;
  if (!row || row.pamphletId !== id) return fail("پیشنهاد اصلاح پیدا نشد", 404);

  try {
    const counts = await voteEditSuggestion({ suggestionId: sid, userId: user.id, value: body.value });
    return ok(counts);
  } catch (e) {
    if (e instanceof EditSuggestionError) return fail(e.message, e.status);
    if (e instanceof RateLimitError) return failRateLimit(e);
    throw e;
  }
}
