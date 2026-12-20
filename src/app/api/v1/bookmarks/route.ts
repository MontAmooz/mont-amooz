// /api/v1/bookmarks — GET (my bookmarks) · POST (bookmark a pamphlet)
// PL-05, ADR-0019: a bookmark is lightweight and independent of library
// membership (owner decision 2026-12-17). Version-change notifications target
// bookmarkers (PL-13).
import { db } from "@/lib/db";
import { canReadPamphlet } from "@/lib/server/access";
import { asString, fail, ok, readJson, requireUser, unauthorized } from "@/lib/server/http";
import type { BookmarkItem } from "@/lib/types";
import { approvedVersionWhere } from "@/lib/server/versions";

const BOOKMARK_INCLUDE = {
  pamphlet: {
    select: {
      id: true,
      title: true,
      grade: true,
      stage: true,
      subject: true,
      versions: { where: approvedVersionWhere, orderBy: { versionNumber: "desc" }, take: 1, select: { versionNumber: true } },
    },
  },
} as const;

type BookmarkRow = {
  pamphletId: string;
  createdAt: Date;
  pamphlet: {
    id: string;
    title: string;
    grade: string;
    stage: string;
    subject: string;
    versions: Array<{ versionNumber: number }>;
  };
};

function toItem(row: BookmarkRow): BookmarkItem {
  return {
    pamphletId: row.pamphletId,
    title: row.pamphlet.title,
    grade: row.pamphlet.grade,
    stage: row.pamphlet.stage,
    subject: row.pamphlet.subject,
    createdAt: row.createdAt.toISOString(),
    versionNumber: row.pamphlet.versions[0]?.versionNumber ?? null,
  };
}

export async function GET() {
  const user = await requireUser();
  if (!user) return unauthorized();
  const rows = await db.bookmark.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    include: BOOKMARK_INCLUDE,
  });
  return ok({ items: rows.map((row) => toItem(row as BookmarkRow)), total: rows.length });
}

export async function POST(req: Request) {
  const user = await requireUser();
  if (!user) return unauthorized();

  const body = await readJson(req);
  const pamphletId = asString(body?.pamphletId)?.trim() ?? "";
  if (!pamphletId) return fail("شناسهٔ جزوه الزامی است");

  const read = await canReadPamphlet(user.id, pamphletId);
  if (!read.canRead) return fail("جزوه پیدا نشد", 404);

  const row = await db.bookmark.upsert({
    where: { userId_pamphletId: { userId: user.id, pamphletId } },
    create: { userId: user.id, pamphletId },
    update: {},
    include: BOOKMARK_INCLUDE,
  });
  return ok({ item: toItem(row as BookmarkRow) }, 201);
}
