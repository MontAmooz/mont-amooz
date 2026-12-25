// GET /api/v1/pamphlets/[id]/diff?from=<n>&to=<n> — what changed between two
// versions (PL-08). Approved versions are public; drafts only for the author
// and admins (ADR-0018), and a draft pair answers the same 404 as a missing one.
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/server/auth";
import { lineDiff } from "@/lib/diff";
import { fail, ok } from "@/lib/server/http";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const url = new URL(req.url);
  const from = Number(url.searchParams.get("from"));
  const to = Number(url.searchParams.get("to"));
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < 1) {
    return fail("شمارهٔ نسخه نامعتبر است");
  }
  if (from === to) return fail("برای مقایسه دو نسخهٔ متفاوت انتخاب کنید");

  const user = await getCurrentUser();
  const p = await db.pamphlet.findUnique({
    where: { id },
    select: {
      authorId: true,
      hiddenAt: true,
      versions: {
        where: { versionNumber: { in: [from, to] } },
        select: { versionNumber: true, content: true, format: true, approvedAt: true, createdAt: true },
      },
    },
  });
  if (!p) return fail("جزوه پیدا نشد", 404);
  if (p.hiddenAt && (!user || (user.id !== p.authorId && !user.isAdmin))) {
    return fail("جزوه پیدا نشد", 404);
  }

  const canSeeDrafts = !!user && (user.id === p.authorId || user.isAdmin);
  const a = p.versions.find((v) => v.versionNumber === from);
  const b = p.versions.find((v) => v.versionNumber === to);
  if (!a || !b) return fail("نسخه پیدا نشد", 404);
  if (!canSeeDrafts && (a.approvedAt === null || b.approvedAt === null)) {
    return fail("نسخه پیدا نشد", 404); // never reveal that a draft exists
  }

  // ADR-0023 §8: raw line diff works for every format (the display is not
  // format-aware). The format of each version rides along so callers can label it.
  const diff = lineDiff(a.content, b.content);
  return ok({
    from: { versionNumber: a.versionNumber, format: a.format, createdAt: a.createdAt.toISOString(), approvedAt: a.approvedAt?.toISOString() ?? null },
    to: { versionNumber: b.versionNumber, format: b.format, createdAt: b.createdAt.toISOString(), approvedAt: b.approvedAt?.toISOString() ?? null },
    added: diff.added,
    removed: diff.removed,
    addedCount: diff.addedCount,
    removedCount: diff.removedCount,
  });
}
