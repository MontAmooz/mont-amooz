// /api/v1/library/[id] — DELETE (remove from my library) · PATCH (mark opened)
// PL-05, ADR-0019. [id] is the pamphlet id; entries are unique per user+pamphlet.
import { db } from "@/lib/db";
import { canReadPamphlet } from "@/lib/server/access";
import { fail, ok, requireUser, unauthorized } from "@/lib/server/http";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) return unauthorized();

  const { id } = await params;
  // deleteMany: owner-scoped and idempotent (no 404 on a double delete).
  const { count } = await db.libraryEntry.deleteMany({ where: { userId: user.id, pamphletId: id } });
  return ok({ removed: count > 0 });
}

export async function PATCH(_req: Request, { params }: { params: Promise<{ id: string }> }) {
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

  const updated = await db.libraryEntry.update({
    where: { id: row.id },
    data: { lastOpenedAt: new Date() },
    select: { lastOpenedAt: true },
  });
  return ok({ lastOpenedAt: updated.lastOpenedAt?.toISOString() ?? null });
}
