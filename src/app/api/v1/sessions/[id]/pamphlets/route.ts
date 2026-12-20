// /api/v1/sessions/[id]/pamphlets
//   GET  - the session's materials (teacher, student, admin)
//   POST - attach a pamphlet (teacher or admin); teacher and student get it in
//          their library (source SESSION)
// PL-12 (ADR-0019): canReadPamphlet restricts session materials to participants.
import { db } from "@/lib/db";
import { asString, fail, ok, readJson, requireUser, unauthorized } from "@/lib/server/http";
import { addLibraryEntries } from "@/lib/server/library";

async function loadSession(id: string) {
  return db.classSession.findUnique({
    where: { id },
    select: { id: true, teacherId: true, studentId: true },
  });
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  if (!user) return unauthorized();
  const session = await loadSession(id);
  if (!session) return fail("جلسه پیدا نشد", 404);
  if (session.teacherId !== user.id && session.studentId !== user.id && !user.isAdmin) {
    return fail("دسترسی ندارید", 403);
  }

  const links = await db.sessionPamphlet.findMany({
    where: { sessionId: id },
    orderBy: { addedAt: "asc" },
    select: { pamphlet: { select: { id: true, title: true, grade: true, stage: true, subject: true } } },
  });
  return ok({ items: links.map((link) => link.pamphlet) });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  if (!user) return unauthorized();
  const session = await loadSession(id);
  if (!session) return fail("جلسه پیدا نشد", 404);
  if (session.teacherId !== user.id && !user.isAdmin) return fail("دسترسی ندارید", 403);

  const body = await readJson(req);
  const pamphletId = asString(body?.pamphletId)?.trim() ?? "";
  if (!pamphletId) return fail("شناسهٔ جزوه الزامی است");
  const pamphlet = await db.pamphlet.findUnique({ where: { id: pamphletId }, select: { id: true } });
  if (!pamphlet) return fail("جزوه پیدا نشد", 404);

  await db.sessionPamphlet.upsert({
    where: { sessionId_pamphletId: { sessionId: id, pamphletId } },
    create: { sessionId: id, pamphletId },
    update: {},
  });
  await addLibraryEntries(
    db,
    [session.teacherId, session.studentId].map((userId) => ({
      userId,
      pamphletId,
      source: "SESSION",
      sourceId: id,
    }))
  );
  return ok({ ok: true }, 201);
}
