// /api/v1/courses/[id]/pamphlets
//   GET  - the course's pamphlets (public metadata)
//   POST - attach a pamphlet (course teacher or admin); enrolled students get
//          it in their library (source COURSE)
// PL-11 (ADR-0019): reading is then gated by canReadPamphlet when the course is paid.
import { db } from "@/lib/db";
import { asString, fail, ok, readJson, requireUser, unauthorized } from "@/lib/server/http";
import { addLibraryEntries } from "@/lib/server/library";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const course = await db.videoCourse.findUnique({ where: { id }, select: { id: true } });
  if (!course) return fail("دوره پیدا نشد", 404);

  const links = await db.coursePamphlet.findMany({
    where: { courseId: id },
    orderBy: { addedAt: "asc" },
    select: { pamphlet: { select: { id: true, title: true, grade: true, stage: true, subject: true } } },
  });
  return ok({ items: links.map((link) => link.pamphlet) });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  if (!user) return unauthorized();

  const course = await db.videoCourse.findUnique({
    where: { id },
    select: { id: true, teacherId: true },
  });
  if (!course) return fail("دوره پیدا نشد", 404);
  if (course.teacherId !== user.id && !user.isAdmin) return fail("دسترسی ندارید", 403);

  const body = await readJson(req);
  const pamphletId = asString(body?.pamphletId)?.trim() ?? "";
  if (!pamphletId) return fail("شناسهٔ جزوه الزامی است");
  const pamphlet = await db.pamphlet.findUnique({ where: { id: pamphletId }, select: { id: true } });
  if (!pamphlet) return fail("جزوه پیدا نشد", 404);

  await db.coursePamphlet.upsert({
    where: { courseId_pamphletId: { courseId: id, pamphletId } },
    create: { courseId: id, pamphletId },
    update: {},
  });

  // Students already enrolled get it in their library (Q11: automatic add).
  const enrollments = await db.courseEnrollment.findMany({
    where: { courseId: id },
    select: { studentId: true },
  });
  await addLibraryEntries(
    db,
    enrollments.map((enrollment) => ({
      userId: enrollment.studentId,
      pamphletId,
      source: "COURSE",
      sourceId: id,
    }))
  );
  return ok({ ok: true }, 201);
}
