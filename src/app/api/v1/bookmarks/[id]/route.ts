// DELETE /api/v1/bookmarks/[id] — remove my bookmark ([id] = pamphlet id)
// PL-05, ADR-0019. Owner-scoped and idempotent.
import { db } from "@/lib/db";
import { ok, requireUser, unauthorized } from "@/lib/server/http";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) return unauthorized();

  const { id } = await params;
  const { count } = await db.bookmark.deleteMany({ where: { userId: user.id, pamphletId: id } });
  return ok({ removed: count > 0 });
}
