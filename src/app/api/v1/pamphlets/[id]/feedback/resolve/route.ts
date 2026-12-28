// /api/v1/pamphlets/[id]/feedback/resolve — POST { field, accept } (ADR-0026).
// The author (or an admin) confirms the community's suggestion → the value is
// written into the pamphlet; declining marks the slot DISMISSED (it can reopen
// only after FEEDBACK_REOPEN_VOTE_GAP new valid votes).
import { db } from "@/lib/db";
import { applySuggestion, type TaxonomyField } from "@/lib/server/feedback";
import { fail, ok, readJson, unauthorized } from "@/lib/server/http";
import { getCurrentUser } from "@/lib/server/auth";

const FIELDS = ["subject", "teachingMethod", "difficulty"] as const;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const body = await readJson(req);
  if (!body) return fail("داده‌های ارسالی نامعتبر است");

  const field = body.field as TaxonomyField;
  if (!FIELDS.includes(field)) return fail("فیلد نامعتبر است");
  const accept = body.accept === true;

  const pamphlet = await db.pamphlet.findUnique({
    where: { id },
    select: { authorId: true },
  });
  if (!pamphlet) return fail("جزوه پیدا نشد", 404);
  if (pamphlet.authorId !== user.id && !user.isAdmin) {
    return fail("فقط نویسندهٔ جزوه می‌تواند تصمیم بگیرد", 403);
  }

  const suggestion = await db.pamphletSuggestion.findUnique({
    where: { pamphletId_field: { pamphletId: id, field } },
  });
  if (!suggestion || suggestion.status !== "PENDING") {
    return fail("پیشنهاد در انتظاری برای این فیلد نیست");
  }

  await applySuggestion(id, field, suggestion.proposedValue, {
    status: accept ? "APPLIED" : "DISMISSED",
    resolvedById: user.id,
    notifyAuthor: false,
  });
  return ok({ resolved: accept ? "APPLIED" : "DISMISSED", value: suggestion.proposedValue });
}
