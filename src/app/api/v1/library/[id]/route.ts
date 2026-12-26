// /api/v1/library/[id] — GET (one entry + reading position) · DELETE (remove)
// · PATCH (mark opened / save the reading position). PL-05/PL-10, ADR-0019 and
// D-023. [id] is the pamphlet id; entries are unique per user+pamphlet.
import { db } from "@/lib/db";
import { canReadPamphlet } from "@/lib/server/access";
import { fail, ok, readJson, requireUser, unauthorized } from "@/lib/server/http";
import { parseReadingPosition, parseStoredPosition } from "@/lib/reading-position";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) return unauthorized();

  const { id } = await params;
  const read = await canReadPamphlet(user.id, id);
  if (!read.canRead) return fail("جزوه پیدا نشد", 404);

  const entry = await db.libraryEntry.findUnique({
    where: { userId_pamphletId: { userId: user.id, pamphletId: id } },
    select: {
      pamphletId: true,
      source: true,
      addedAt: true,
      lastOpenedAt: true,
      lastPosition: true,
      progressPercent: true,
    },
  });
  // ADR-0024: a readable pamphlet without an entry is an empty answer, not an error.
  if (!entry) return ok({ entry: null });

  return ok({
    entry: {
      pamphletId: entry.pamphletId,
      source: entry.source,
      addedAt: entry.addedAt.toISOString(),
      lastOpenedAt: entry.lastOpenedAt?.toISOString() ?? null,
      progressPercent: entry.progressPercent,
      position: parseStoredPosition(entry.lastPosition),
    },
  });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) return unauthorized();

  const { id } = await params;
  // deleteMany: owner-scoped and idempotent (no 404 on a double delete).
  const { count } = await db.libraryEntry.deleteMany({ where: { userId: user.id, pamphletId: id } });
  return ok({ removed: count > 0 });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) return unauthorized();

  const { id } = await params;
  const read = await canReadPamphlet(user.id, id);
  if (!read.canRead) return fail("جزوه پیدا نشد", 404);

  const row = await db.libraryEntry.findUnique({
    where: { userId_pamphletId: { userId: user.id, pamphletId: id } },
    select: { id: true },
  });
  if (!row) return fail("این جزوه در کتابخانهٔ شما نیست", 404);

  // An empty body only marks the pamphlet opened (the reader calls this on
  // mount); `position` additionally stores the D-023 anchor.
  const body = await readJson(req);
  let position: ReturnType<typeof parseReadingPosition> = null;
  if (body && body.position !== undefined) {
    position = parseReadingPosition(body.position);
    if (!position) return fail("موقعیت مطالعهٔ ارسالی نامعتبر است");
  }

  const updated = await db.libraryEntry.update({
    where: { id: row.id },
    data: {
      lastOpenedAt: new Date(),
      ...(position
        ? { lastPosition: JSON.stringify(position), progressPercent: Math.round(position.percent) }
        : {}),
    },
    select: { lastOpenedAt: true, lastPosition: true, progressPercent: true },
  });

  return ok({
    lastOpenedAt: updated.lastOpenedAt?.toISOString() ?? null,
    progressPercent: updated.progressPercent,
    position: parseStoredPosition(updated.lastPosition),
  });
}
