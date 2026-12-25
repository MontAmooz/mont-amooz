// GET /api/v1/pamphlets/[id] — PamphletDetail (increments viewCount)
import { db } from "@/lib/db";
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
  });
  // PL-14: version content must never be served from a browser/intermediary
  // cache - a stale copy would look like the latest version (risk R2).
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
