// GET /api/v1/merge-requests/[id] — MRDetail (contents + diff + canReview)
import { db } from "@/lib/db";
import { isPamphletFormat } from "@/lib/constants";
import { lineDiff } from "@/lib/diff";
import { getCurrentUser } from "@/lib/server/auth";
import { fail, ok } from "@/lib/server/http";
import { extractPlainText } from "@/lib/server/pamphlet-engine";
import { toMRItem } from "@/lib/server/serializers";
import { approvedVersionWhere } from "@/lib/server/versions";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();

  const mr = await db.mergeRequest.findUnique({
    where: { id },
    include: {
      source: {
        select: {
          id: true,
          title: true,
          authorId: true,
          versions: { select: { content: true, format: true }, orderBy: { versionNumber: "desc" }, take: 1 },
        },
      },
      target: {
        select: {
          id: true,
          title: true,
          authorId: true,
          // PL-07: compare against the published target, not a draft.
          versions: {
            where: approvedVersionWhere,
            select: { content: true, format: true },
            orderBy: { versionNumber: "desc" },
            take: 1,
          },
        },
      },
      createdBy: { select: { id: true, fullName: true } },
      reviewedBy: { select: { id: true, fullName: true } },
    },
  });
  if (!mr) return fail("پیشنهاد ادغام پیدا نشد", 404);

  const sourceVersion = mr.source.versions[0];
  const targetVersion = mr.target.versions[0];
  const sourceContent = sourceVersion?.content ?? "";
  const targetContent = targetVersion?.content ?? "";
  const sourceFormat = isPamphletFormat(sourceVersion?.format)
    ? sourceVersion.format
    : "markdown";
  const targetFormat = isPamphletFormat(targetVersion?.format)
    ? targetVersion.format
    : "markdown";

  // ADR-0023 §8: same-format MRs compare raw lines; a cross-format MR (which
  // approval rejects) compares plain text so the reviewer still sees the change.
  const diff =
    sourceFormat === targetFormat
      ? lineDiff(targetContent, sourceContent)
      : lineDiff(
          extractPlainText(targetFormat, targetContent),
          extractPlainText(sourceFormat, sourceContent)
        );

  return ok({
    ...toMRItem(mr),
    sourceContent,
    targetContent,
    sourceFormat,
    targetFormat,
    diff,
    canReview: !!user && user.id === mr.target.authorId,
  });
}
