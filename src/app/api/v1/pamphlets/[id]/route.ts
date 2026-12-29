// GET /api/v1/pamphlets/[id] — PamphletDetail (increments viewCount)
import { db } from "@/lib/db";
import { FEEDBACK_QUESTIONS, FEEDBACK_PUBLIC_MIN_VOTES, type FeedbackQuestionKey } from "@/lib/constants";
import {
  aggregateField,
  autoApplyExpired,
  conflictsWithStored,
  countValidVotes,
  parseFeedbackJson,
  type FeedbackRow,
} from "@/lib/server/feedback";
import { sweepEditSuggestions } from "@/lib/server/edit-suggestions";
import { getCurrentUser } from "@/lib/server/auth";
import { signedDownloadUrl, signedHtmlUrl } from "@/lib/server/storage";
import { canReadPamphlet } from "@/lib/server/access";
import { fail, ok } from "@/lib/server/http";
import { renderHtmlDocumentHtml } from "@/lib/server/pamphlet-engine/html";
import {
  attachmentExt,
  buildContributors,
  pamphletSummaryInclude,
  toPamphletSummary,
  toReviewItem,
} from "@/lib/server/serializers";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();

  const p = await db.pamphlet.findUnique({
    where: { id },
    include: {
      ...pamphletSummaryInclude,
      versions: {
        select: {
          id: true,
          versionNumber: true,
          content: true,
          format: true,
          changeSummary: true,
          createdAt: true,
          approvedAt: true,
          createdBy: { select: { id: true, fullName: true } },
        },
        orderBy: { versionNumber: "desc" },
      },
      contributions: {
        include: { user: { select: { id: true, fullName: true } } },
      },
    },
  });
  if (!p) return fail("جزوه پیدا نشد", 404);

  // P20/PL-11/PL-12 — one shared rule (ADR-0019): a hidden pamphlet, a paid-course
  // pamphlet without enrollment and session material all answer the same 404 to
  // outsiders (the author and admins still see their own content).
  const read = await canReadPamphlet(user?.id ?? null, id);
  if (!read.canRead) return fail("جزوه پیدا نشد", 404);

  // Fire-and-forget view counter (best-effort).
  void db.pamphlet
    .update({ where: { id }, data: { viewCount: { increment: 1 } } })
    .catch(() => undefined);

  const [openMergeRequestCount, commentCount, myReviewRow] = await Promise.all([
    db.mergeRequest.count({ where: { targetId: id, status: "OPEN" } }),
    // P19 — live Q&A comment count for the tab badge (soft-deleted excluded)
    db.pamphletComment.count({ where: { pamphletId: id, deletedAt: null } }),
    user
      ? db.review.findUnique({
          where: { pamphletId_userId: { pamphletId: id, userId: user.id } },
          include: {
            user: { select: { id: true, fullName: true, title: true } },
            votes: { select: { userId: true, value: true } },
          },
        })
      : Promise.resolve(null),
  ]);

  // PL-07 (ADR-0018): the public sees only approved versions; the author and
  // admins also see drafts (labelled «پیش‌نویس» in the UI).
  const canSeeDrafts = !!user && (user.id === p.authorId || user.isAdmin);
  const isAuthorOrAdmin = canSeeDrafts;

  // ADR-0026 — feedback aggregate + (author/admin) full distribution.
  // The lazy deadline sweep runs before any suggestion read, so a 14-day
  // expired PENDING slot is applied before the banner is built (no stale read).
  await autoApplyExpired(id).catch(() => undefined);
  // ADR-0028 — same lazy sweep for «پیشنهاد اصلاح» deadlines
  await sweepEditSuggestions(id).catch(() => undefined);
  const feedbackRows = await db.pamphletFeedback.findMany({
    where: { pamphletId: id },
    select: { userId: true, questionKey: true, value: true, evidence: true },
  });
  // re-read the taxonomy AFTER the sweep: a just-applied suggestion must be
  // reflected in `p.subject`/conflicts within this same response (review N3)
  const taxonomy = await db.pamphlet.findUnique({
    where: { id },
    select: { subject: true, teachingMethod: true, difficulty: true },
  });

  const visibleVersions = canSeeDrafts ? p.versions : p.versions.filter((v) => v.approvedAt !== null);
  const visibleVersionIds = new Set(visibleVersions.map((v) => v.id));
  const visibleAttachments = p.attachments.filter(
    (a) => canSeeDrafts || visibleVersionIds.has(a.versionId)
  );
  const latest = visibleVersions[0];
  // P93.6: HTML pamphlets are sanitized server-side for the sandboxed iframe.
  const renderedHtml =
    latest && latest.format === "html"
      ? renderHtmlDocumentHtml(latest.content, { title: p.title })
      : null;
  const summary = toPamphletSummary(p);
  const newestAttachment = [...visibleAttachments].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
  )[0];

  const response = ok({
    ...summary,
    // review N6 — the sweep may have applied a suggestion moments ago; the
    // re-read taxonomy is fresher than the row loaded at the top of the handler
    subject: taxonomy ? taxonomy.subject : summary.subject,
    teachingMethod: taxonomy ? taxonomy.teachingMethod : summary.teachingMethod,
    difficulty: taxonomy ? taxonomy.difficulty : summary.difficulty,
    versionCount: visibleVersions.length,
    hasAttachment: visibleAttachments.length > 0,
    attachmentType: newestAttachment ? attachmentExt(newestAttachment.contentType) : null,
    content: latest?.content ?? "",
    format: latest?.format ?? "markdown",
    renderedHtml,
    latestVersionNumber: latest?.versionNumber ?? 0,
    versions: visibleVersions.map((v) => ({
      id: v.id,
      versionNumber: v.versionNumber,
      format: v.format,
      changeSummary: v.changeSummary,
      createdAt: v.createdAt.toISOString(),
      approvedAt: v.approvedAt?.toISOString() ?? null,
      createdBy: v.createdBy,
    })),
    contributors: buildContributors(p.contributions, p.authorId),
    attachments: visibleAttachments.map((a) => ({
      id: a.id,
      fileName: a.fileName,
      contentType: a.contentType,
      sizeBytes: a.sizeBytes,
      signedUrl: signedDownloadUrl(a.id),
      htmlUrl: a.contentType === "application/pdf" ? null : signedHtmlUrl(a.id),
      // PL-09: the version label shown next to a download.
      versionNumber: visibleVersions.find((v) => v.id === a.versionId)?.versionNumber ?? null,
      createdAt: a.createdAt.toISOString(),
    })),
    openMergeRequestCount,
    commentCount,
    isMine: !!user && user.id === p.authorId,
    myReview: myReviewRow ? toReviewItem(myReviewRow, user?.id ?? null) : null,
    feedback: buildFeedbackView(feedbackRows, user?.id ?? null, taxonomy ?? p),
    feedbackDistribution: isAuthorOrAdmin
      ? buildFeedbackDistribution(feedbackRows)
      : null,
    feedbackSuggestions: isAuthorOrAdmin ? await pendingSuggestions(id) : [],
  });
  // PL-14: version content must never be served from a browser/intermediary
  // cache - a stale copy would look like the latest version (risk R2).
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

// ---------- ADR-0026 — feedback response builders ----------

type FeedbackSelectRow = {
  userId: string;
  questionKey: string;
  value: string;
  evidence: string | null;
};

type PamphletTaxonomy = {
  subject: string | null;
  teachingMethod: string | null;
  difficulty: string | null;
};

/** Public per-question aggregate line, shown only past the public threshold. */
function buildFeedbackSummary(rows: FeedbackSelectRow[]) {
  const summary: Array<{
    questionKey: FeedbackQuestionKey;
    validCount: number;
    top: string | null;
    topPercent: number | null;
    unsureCount?: number;
  }> = [];
  for (const def of Object.values(FEEDBACK_QUESTIONS)) {
    const agg = aggregateField(rows, def.key);
    if (agg.validCount < FEEDBACK_PUBLIC_MIN_VOTES) continue;
    if (agg.top === null) continue; // e.g. all-unsure: nothing to announce
    const entry: (typeof summary)[number] = {
      questionKey: def.key,
      validCount: agg.validCount,
      top: agg.top,
      topPercent: agg.topPercent,
    };
    if (def.key === "SUBJECT") {
      entry.unsureCount = countValidVotes(rows, def.key).unsureCount;
    }
    summary.push(entry);
  }
  return summary;
}

/** Public feedback view: aggregate lines + the viewer's own editable answers. */
function buildFeedbackView(
  rows: FeedbackSelectRow[],
  viewerId: string | null,
  pamphlet: PamphletTaxonomy
) {
  const summary = buildFeedbackSummary(rows);
  const conflicts = (Object.values(FEEDBACK_QUESTIONS) as Array<(typeof FEEDBACK_QUESTIONS)[FeedbackQuestionKey]>)
    .filter((def) => def.field)
    .map((def) => {
      const agg = aggregateField(rows, def.key);
      const field = def.field as keyof PamphletTaxonomy;
      return conflictsWithStored(agg, pamphlet[field]) ? field : null;
    })
    .filter((f): f is keyof PamphletTaxonomy => f !== null);
  const myAnswers: Record<string, string | string[]> = {};
  if (viewerId) {
    for (const row of rows) {
      if (row.userId !== viewerId) continue;
      const parsed = parseFeedbackJson(row.value);
      if (parsed !== null) myAnswers[row.questionKey] = parsed;
    }
  }
  return { myAnswers, summary, conflicts };
}

/** Author/admin distribution: full counts per option, no individual voters. */
function buildFeedbackDistribution(rows: FeedbackSelectRow[]) {
  return {
    questions: Object.values(FEEDBACK_QUESTIONS).map((def) => {
      const { counts, validCount } = countValidVotes(rows, def.key);
      return { questionKey: def.key, validCount, counts };
    }),
  };
}

/** Pending community suggestions for the author banner. */
async function pendingSuggestions(pamphletId: string) {
  const rows = await db.pamphletSuggestion.findMany({
    where: { pamphletId, status: "PENDING" },
    orderBy: { createdAt: "asc" },
  });
  return rows.map((s) => ({
    field: s.field as "subject" | "teachingMethod" | "difficulty",
    proposedValue: s.proposedValue,
    validVoteCount: s.validVoteCount,
    status: s.status as "PENDING" | "APPLIED" | "DISMISSED",
    createdAt: s.createdAt.toISOString(),
  }));
}
