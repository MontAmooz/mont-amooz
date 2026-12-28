// /api/v1/pamphlets/[id]/edit-suggestions/[sid]/decide — accept | reject
// فقط نویسندهٔ جزوه؛ accept در تراکنش CAS: claim → بازخوانیِ نسخهٔ فعلی →
// جای‌گذاری متن → نسخهٔ تازهٔ تأییدشده + مشارکت (ADR-0028 §۳/§۴، P31.5 pattern)
import { db } from "@/lib/db";
import { decideEditSuggestion, EditSuggestionError } from "@/lib/server/edit-suggestions";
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
  const action = body.action;
  if (action !== "accept" && action !== "reject") {
    return fail("عملیات باید «accept» یا «reject» باشد");
  }

  // the suggestion must belong to the pamphlet in the path
  const row = await db.pamphletEditSuggestion.findUnique({
    where: { id: sid },
    select: { pamphletId: true },
  });
  const { id } = await params;
  if (!row || row.pamphletId !== id) return fail("پیشنهاد اصلاح پیدا نشد", 404);

  try {
    const result = await decideEditSuggestion({ suggestionId: sid, userId: user.id, action });
    return ok(result);
  } catch (e) {
    if (e instanceof EditSuggestionError) return fail(e.message, e.status);
    if (e instanceof RateLimitError) return failRateLimit(e);
    throw e;
  }
}
