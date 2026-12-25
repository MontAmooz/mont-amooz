// POST /api/v1/pamphlets/[id]/versions — publish a new version (author only)
// GET  /api/v1/pamphlets/[id]/versions — version history visible to the caller
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/server/auth";
import { countContentLines, lineDiff } from "@/lib/diff";
import { asString, fail, ok, readJson, requireUser, unauthorized } from "@/lib/server/http";
import { approvalFor } from "@/lib/server/versions";
import { extractPlainText, formatDisabledError, resolveFormatInput, sanitizeHtmlContent, validateContent } from "@/lib/server/pamphlet-engine";
import { PAMPHLET_CONTENT_MIN_LENGTH, isPamphletFormat } from "@/lib/constants";
import { notifyBookmarkersOfApprovedVersion } from "@/lib/server/version-notify";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  if (!user) return unauthorized();

  const body = await readJson(req);
  if (!body) return fail("داده‌های ارسالی نامعتبر است");

  let content = asString(body.content) ?? "";
  const changeSummary = asString(body.changeSummary)?.trim() ?? "";
  if (changeSummary.length > 200) return fail("خلاصهٔ تغییرات حداکثر ۲۰۰ نویسه است");

  const p = await db.pamphlet.findUnique({
    where: { id },
    select: {
      authorId: true,
      title: true,
      versions: {
        select: { versionNumber: true, content: true, format: true },
        orderBy: { versionNumber: "desc" },
        take: 1,
      },
    },
  });
  if (!p) return fail("جزوه پیدا نشد", 404);
  if (p.authorId !== user.id) {
    return fail("فقط نویسندهٔ جزوه می‌تواند نسخهٔ جدید منتشر کند", 403);
  }

  const latest = p.versions[0];
  // ADR-0023 §8: a new version may change the format; missing → keep latest.
  const fallback = isPamphletFormat(latest?.format) ? latest.format : "markdown";
  const formatResult = resolveFormatInput(body.format, fallback);
  if ("error" in formatResult) return fail(formatResult.error);
  const format = formatResult.format;
  // P93.12: the rollout flag can keep tool-dependent formats off.
  const disabled = formatDisabledError(format);
  if (disabled) return fail(disabled);
  // HTML content is sanitized before it is stored (ADR-0023 §4).
  if (format === "html") content = sanitizeHtmlContent(content);
  if (content.trim().length < PAMPHLET_CONTENT_MIN_LENGTH) {
    return fail("محتوای نسخه باید حداقل ۳۰ نویسه باشد");
  }
  const contentError = validateContent(format, content);
  if (contentError) return fail(contentError);
  const nextNumber = (latest?.versionNumber ?? 0) + 1;
  const latestFormat = latest && isPamphletFormat(latest.format) ? latest.format : "markdown";
  // ADR-0023 §8: when a version switches format, score the change on plain
  // text instead of comparing two different markup languages.
  const addedCount = latest
    ? latestFormat === format
      ? lineDiff(latest.content, content).addedCount
      : lineDiff(
          extractPlainText(latestFormat, latest.content),
          extractPlainText(format, content)
        ).addedCount
    : countContentLines(content);

  await db.$transaction([
    db.pamphletVersion.create({
      data: {
        pamphletId: id,
        versionNumber: nextNumber,
        content,
        format,
        changeSummary: changeSummary || null,
        createdById: user.id,
        // ADR-0018 / PD-0001 Q1: the author is the approver (recorded).
        ...approvalFor(user.id),
      },
    }),
    db.pamphlet.update({ where: { id }, data: { updatedAt: new Date() } }),
    db.contribution.upsert({
      where: { pamphletId_userId: { pamphletId: id, userId: user.id } },
      create: { pamphletId: id, userId: user.id, score: Math.max(addedCount, 10) },
      update: { score: { increment: addedCount } },
    }),
  ]);

  // PL-13: the approval event notifies bookmarkers (best-effort, after commit).
  await notifyBookmarkersOfApprovedVersion({
    pamphletId: id,
    pamphletTitle: p.title,
    versionNumber: nextNumber,
    actorId: user.id,
  });

  return ok({ versionNumber: nextNumber }, 201);
}

// PL-08 (ADR-0018): the public gets approved versions only; the author and
// admins also get drafts, each with its approval state for the «پیش‌نویس»
// label. Content is not included here (the diff endpoint serves comparisons).
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();

  const p = await db.pamphlet.findUnique({
    where: { id },
    select: {
      authorId: true,
      hiddenAt: true,
      versions: {
        select: {
          id: true,
          versionNumber: true,
          format: true,
          changeSummary: true,
          createdAt: true,
          approvedAt: true,
          createdBy: { select: { id: true, fullName: true } },
        },
        orderBy: { versionNumber: "desc" },
      },
    },
  });
  if (!p) return fail("جزوه پیدا نشد", 404);
  if (p.hiddenAt && (!user || (user.id !== p.authorId && !user.isAdmin))) {
    return fail("جزوه پیدا نشد", 404);
  }
  const canSeeDrafts = !!user && (user.id === p.authorId || user.isAdmin);
  const versions = (canSeeDrafts ? p.versions : p.versions.filter((v) => v.approvedAt !== null)).map((v) => ({
    id: v.id,
    versionNumber: v.versionNumber,
    format: v.format,
    changeSummary: v.changeSummary,
    createdAt: v.createdAt.toISOString(),
    approvedAt: v.approvedAt?.toISOString() ?? null,
    createdBy: v.createdBy,
  }));
  return ok({ versions, currentVersionNumber: versions[0]?.versionNumber ?? 0 });
}
