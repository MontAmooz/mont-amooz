// /api/v1/pamphlets/[id]/edit-suggestions — «پیشنهاد اصلاح» (ADR-0028، موج ۱)
// POST: ثبت پیشنهاد (خوانندهٔ واردشده؛ نویسنده مستقیم ویرایش می‌کند)
// GET: فهرست پیشنهادهای جزوه — نویسنده/ادمین همه وضعیت‌ها؛ بقیه فقط بازها
import { db } from "@/lib/db";
import { canReadPamphlet } from "@/lib/server/access";
import {
  createEditSuggestion,
  EditSuggestionError,
  sweepEditSuggestions,
} from "@/lib/server/edit-suggestions";
import { fail, failRateLimit, ok, readJson, requireUser, unauthorized } from "@/lib/server/http";
import { RateLimitError } from "@/lib/server/rate-limit";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  if (!user) return unauthorized();

  const body = await readJson(req);
  if (!body) return fail("داده‌های ارسالی نامعتبر است");
  const selectedText = body.selectedText;
  const suggestedText = body.suggestedText;
  const note = body.note;
  if (
    typeof selectedText !== "string" ||
    typeof suggestedText !== "string" ||
    (note !== undefined && note !== null && typeof note !== "string")
  ) {
    return fail("داده‌های ارسالی نامعتبر است");
  }

  try {
    const suggestion = await createEditSuggestion({
      pamphletId: id,
      userId: user.id,
      selectedText,
      suggestedText,
      note: note ?? undefined,
    });
    return ok({ suggestion }, 201);
  } catch (e) {
    if (e instanceof EditSuggestionError) return fail(e.message, e.status);
    if (e instanceof RateLimitError) return failRateLimit(e);
    throw e;
  }
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();

  const read = await canReadPamphlet(user?.id ?? null, id);
  if (!read.canRead) return fail("جزوه پیدا نشد", 404);

  // lazy deadline sweep — same pattern as ADR-0026 on the detail read
  await sweepEditSuggestions(id).catch(() => undefined);

  const pamphlet = await db.pamphlet.findUnique({
    where: { id },
    select: { authorId: true },
  });
  const isAuthorOrAdmin = !!user && (user.isAdmin || pamphlet?.authorId === user.id);

  const suggestions = await db.pamphletEditSuggestion.findMany({
    where: { pamphletId: id, ...(isAuthorOrAdmin ? {} : { status: "OPEN" }) },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      selectedText: true,
      suggestedText: true,
      note: true,
      status: true,
      autoApplied: true,
      baseVersionNumber: true,
      endorseCount: true,
      opposeCount: true,
      deadlineAt: true,
      createdAt: true,
      appliedVersionId: true,
      createdBy: { select: { fullName: true } },
      appliedVersion: { select: { versionNumber: true } },
      votes: { select: { userId: true, value: true } },
    },
  });

  return ok({
    suggestions: suggestions.map((s) => ({
      id: s.id,
      selectedText: s.selectedText,
      suggestedText: s.suggestedText,
      note: s.note,
      status: s.status,
      autoApplied: s.autoApplied,
      baseVersionNumber: s.baseVersionNumber,
      appliedVersionNumber: s.appliedVersion?.versionNumber ?? null,
      endorseCount: s.endorseCount,
      opposeCount: s.opposeCount,
      deadlineAt: s.deadlineAt,
      createdAt: s.createdAt,
      suggesterName: s.createdBy.fullName,
      myVote: user ? s.votes.find((v) => v.userId === user.id)?.value ?? null : null,
    })),
  });
}
