// /api/v1/library — GET (my entries) · POST (add a pamphlet to my library)
// PL-05, ADR-0019. Membership is independent of bookmarks (/api/v1/bookmarks).
import { db } from "@/lib/db";
import { canReadPamphlet } from "@/lib/server/access";
import { asString, fail, ok, readJson, requireUser, unauthorized } from "@/lib/server/http";
import type { LibraryItem } from "@/lib/types";

const ENTRY_INCLUDE = {
  pamphlet: {
    select: {
      id: true,
      title: true,
      grade: true,
      subject: true,
      author: { select: { fullName: true } },
    },
  },
} as const;

type EntryRow = {
  id: string;
  pamphletId: string;
  source: string;
  addedAt: Date;
  lastOpenedAt: Date | null;
  pamphlet: { id: string; title: string; grade: string; subject: string; author: { fullName: string } };
};

function toItem(row: EntryRow, available: boolean, bookmarked: boolean): LibraryItem {
  return {
    id: row.id,
    pamphletId: row.pamphletId,
    title: row.pamphlet.title,
    grade: row.pamphlet.grade,
    subject: row.pamphlet.subject,
    authorName: row.pamphlet.author.fullName,
    source: row.source,
    addedAt: row.addedAt.toISOString(),
    lastOpenedAt: row.lastOpenedAt?.toISOString() ?? null,
    available,
    bookmarked,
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

  // A hidden/removed pamphlet keeps its entry and shows as unavailable (PD-0001 Q10).
  const items = await Promise.all(
    rows.map(async (row) => {
      const read = await canReadPamphlet(user.id, row.pamphletId);
      return toItem(row as EntryRow, read.canRead, bookmarked.has(row.pamphletId));
    })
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
