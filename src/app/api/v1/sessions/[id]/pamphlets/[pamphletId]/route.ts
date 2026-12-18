// DELETE /api/v1/sessions/[id]/pamphlets/[pamphletId] - detach a material
// (teacher or admin) and drop the library entries it created.
import { db } from "@/lib/db";
import { fail, ok, requireUser, unauthorized } from "@/lib/server/http";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string; pamphletId: string }> }) {
  const { id, pamphletId } = await params;
  const user = await requireUser();
  if (!user) return unauthorized();

  const session = await db.classSession.findUnique({ where: { id }, select: { teacherId: true } });
  if (!session) return fail("جلسه پیدا نشد", 404);
  if (session.teacherId !== user.id && !user.isAdmin) return fail("دسترسی ندارید", 403);

  const link = await db.sessionPamphlet.findUnique({
    where: { sessionId_pamphletId: { sessionId: id, pamphletId } },
    select: { sessionId: true },
  });
  if (!link) return fail("این جزوه به جلسه وصل نیست", 404);

  await db.$transaction([
    db.sessionPamphlet.delete({ where: { sessionId_pamphletId: { sessionId: id, pamphletId } } }),
    db.libraryEntry.deleteMany({ where: { pamphletId, source: "SESSION", sourceId: id } }),
  ]);
  return ok({ removed: true });
}
