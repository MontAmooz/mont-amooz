// DELETE /api/v1/courses/[id]/pamphlets/[pamphletId] - detach a pamphlet
// (course teacher or admin) and drop the auto-added library entries.
import { db } from "@/lib/db";
import { fail, ok, requireUser, unauthorized } from "@/lib/server/http";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string; pamphletId: string }> }) {
  const { id, pamphletId } = await params;
  const user = await requireUser();
  if (!user) return unauthorized();

  const course = await db.videoCourse.findUnique({ where: { id }, select: { teacherId: true } });
  if (!course) return fail("دوره پیدا نشد", 404);
  if (course.teacherId !== user.id && !user.isAdmin) return fail("دسترسی ندارید", 403);

  const link = await db.coursePamphlet.findUnique({
    where: { courseId_pamphletId: { courseId: id, pamphletId } },
    select: { courseId: true },
  });
  if (!link) return fail("این جزوه به دوره وصل نیست", 404);

  await db.$transaction([
    db.coursePamphlet.delete({ where: { courseId_pamphletId: { courseId: id, pamphletId } } }),
    // Only the entries this course created.
    db.libraryEntry.deleteMany({ where: { pamphletId, source: "COURSE", sourceId: id } }),
  ]);
  return ok({ removed: true });
}
