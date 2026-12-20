// /api/v1/library — GET (my entries) · POST (add a pamphlet to my library)
// PL-05, ADR-0019. Membership is independent of bookmarks (/api/v1/bookmarks).
import { db } from "@/lib/db";
import { canReadPamphlet, canReadPamphlets } from "@/lib/server/access";
import { asString, fail, ok, readJson, requireUser, unauthorized } from "@/lib/server/http";
import type { LibraryItem } from "@/lib/types";
import { approvedVersionWhere } from "@/lib/server/versions";

const ENTRY_INCLUDE = {
  pamphlet: {
    select: {
      id: true,
      title: true,
      grade: true,
      stage: true,
      subject: true,
      author: { select: { fullName: true } },
      // Latest submitted version: the reader shows it as a version badge and
      // marks it unseen until the entry is opened (D-007/D-008).
      versions: { where: approvedVersionWhere, orderBy: { versionNumber: "desc" }, take: 1, select: { versionNumber: true, createdAt: true } },
    },
  },
} as const;

type EntryRow = {
  id: string;
  pamphletId: string;
  source: string;
  addedAt: Date;
  lastOpenedAt: Date | null;
  progressPercent: number | null;
  pamphlet: {
    id: string;
    title: string;
    grade: string;
    stage: string;
    subject: string;
    author: { fullName: string };
    versions: Array<{ versionNumber: number; createdAt: Date }>;
  };
};

function toItem(row: EntryRow, available: boolean, bookmarked: boolean): LibraryItem {
  const latest = row.pamphlet.versions[0] ?? null;
  return {
    id: row.id,
    pamphletId: row.pamphletId,
    title: row.pamphlet.title,
    grade: row.pamphlet.grade,
    stage: row.pamphlet.stage,
    subject: row.pamphlet.subject,
    authorName: row.pamphlet.author.fullName,
    source: row.source,
    addedAt: row.addedAt.toISOString(),
    lastOpenedAt: row.lastOpenedAt?.toISOString() ?? null,
    progressPercent: row.progressPercent,
    available,
    bookmarked,
    versionNumber: latest?.versionNumber ?? null,
    versionAt: latest?.createdAt.toISOString() ?? null,
    unseen: latest ? !row.lastOpenedAt || latest.createdAt > row.lastOpenedAt : false,
  };
}

export async function GET() {
  const user = await requireUser();
  if (!user) return unauthorized();

  const [rows, bookmarks] = await Promise.all([
    db.libraryEntry.findMany({
      where: { userId: user.id },
      orderBy: [{ lastOpenedAt: "desc" }, { addedAt: "desc" }],
      include: ENTRY_INCLUDE,
    }),
    db.bookmark.findMany({ where: { userId: user.id }, select: { pamphletId: true } }),
  ]);
  const bookmarked = new Set(bookmarks.map((b) => b.pamphletId));

  // One access decision per entry in a bounded number of queries — the list
  // must not run the full access rule once per row (N+1).
  const decisions = await canReadPamphlets(
    user.id,
    rows.map((row) => row.pamphletId)
  );

  // A hidden/removed pamphlet keeps its entry and shows as unavailable (PD-0001 Q10).
  const items = rows.map((row) =>
    toItem(
      row as EntryRow,
      decisions.get(row.pamphletId)?.canRead ?? false,
      bookmarked.has(row.pamphletId)
    )
  );
  return ok({ items, total: items.length });
}

export async function POST(req: Request) {
  const user = await requireUser();
  if (!user) return unauthorized();

  const body = await readJson(req);
  const pamphletId = asString(body?.pamphletId)?.trim() ?? "";
  if (!pamphletId) return fail("شناسهٔ جزوه الزامی است");

  const read = await canReadPamphlet(user.id, pamphletId);
  if (!read.canRead) return fail("جزوه پیدا نشد", 404);

  // Idempotent: adding twice keeps the first source and date. A client may only
  // create MANUAL entries; COURSE/PURCHASE come from the server flows.
  const row = await db.libraryEntry.upsert({
    where: { userId_pamphletId: { userId: user.id, pamphletId } },
    create: { userId: user.id, pamphletId, source: "MANUAL" },
    update: {},
    include: ENTRY_INCLUDE,
  });
  return ok({ item: toItem(row as EntryRow, true, false) }, 201);
}
