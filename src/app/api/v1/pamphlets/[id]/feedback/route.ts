// /api/v1/pamphlets/[id]/feedback — POST (upsert one answer, ADR-0026).
// Login required; the vote needs the reading witness (30s or 15% scroll);
// 20 new feedbacks / 24h per user (spam cap). The first save of a
// (pamphlet, user, question) row increments the user's feedbackCount.
import { db } from "@/lib/db";
import {
  FEEDBACK_DAILY_CAP,
  FEEDBACK_QUESTION_KEYS,
  type FeedbackQuestionKey,
} from "@/lib/constants";
import {
  evidenceOk,
  parseFeedbackValue,
  refreshSuggestions,
  type Evidence,
} from "@/lib/server/feedback";
import { canReadPamphlet } from "@/lib/server/access";
import { fail, ok, readJson, unauthorized } from "@/lib/server/http";
import { getCurrentUser } from "@/lib/server/auth";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const read = await canReadPamphlet(user.id, id);
  if (!read.canRead) return fail("جزوه پیدا نشد", 404);

  const body = await readJson(req);
  if (!body) return fail("داده‌های ارسالی نامعتبر است");

  const questionKey = body.questionKey as FeedbackQuestionKey;
  if (!FEEDBACK_QUESTION_KEYS.includes(questionKey)) {
    return fail("سؤال بازخورد معتبر نیست");
  }
  const value = parseFeedbackValue(questionKey, body.value);
  if (value === null) return fail("گزینهٔ بازخورد معتبر نیست");

  const evidenceInput = body.evidence ?? null;
  const evidence: Evidence | null =
    evidenceInput && typeof evidenceInput === "object"
      ? {
          readingSeconds: Number((evidenceInput as Evidence).readingSeconds),
          scrollPercent: Number((evidenceInput as Evidence).scrollPercent),
        }
      : null;
  if (!evidenceOk(evidence)) {
    return fail("برای رأی دادن باید جزوه را کمی بخوانی");
  }

  // spam cap: 20 new feedback rows in the last 24h
  const capCutoff = new Date(Date.now() - 24 * 3600 * 1000);
  const recent = await db.pamphletFeedback.count({
    where: { userId: user.id, createdAt: { gt: capCutoff } },
  });
  const existing = await db.pamphletFeedback.findUnique({
    where: {
      pamphletId_userId_questionKey: { pamphletId: id, userId: user.id, questionKey },
    },
  });
  if (!existing && recent >= FEEDBACK_DAILY_CAP) {
    return fail("سقف بازخورد روزانه پر شده است؛ فردا دوباره");
  }

  const evidenceJson = JSON.stringify(evidence);
  await db.pamphletFeedback.upsert({
    where: {
      pamphletId_userId_questionKey: { pamphletId: id, userId: user.id, questionKey },
    },
    create: { pamphletId: id, userId: user.id, questionKey, value, evidence: evidenceJson },
    update: { value, evidence: evidenceJson },
  });
  if (!existing) {
    // motivation (P99): a small contribution score for every counted feedback
    void db.user
      .update({ where: { id: user.id }, data: { feedbackCount: { increment: 1 } } })
      .catch(() => undefined);
  }

  // threshold → suggestion pipeline (refreshSuggestions swallows its own errors)
  await refreshSuggestions(id, user.id);

  return ok({ saved: true });
}
