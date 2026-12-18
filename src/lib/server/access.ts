// PL-05 (ADR-0019) — the single source of truth for "may this user read this
// pamphlet". The library list, the reader and signed-URL issuance must all use
// it so the rule can never diverge between routes.
import { db } from "@/lib/db";

export type ReadDenyReason =
  | "NOT_FOUND" // missing, or hidden from strangers (same 404 as GET /pamphlets/[id])
  | "COURSE_REQUIRED" // PL-11: paid-course pamphlet without an enrollment
  | "SESSION_REQUIRED" // PL-12: session material without being a participant
  | "PURCHASE_REQUIRED"; // reserved: paid pamphlet without an entitlement (after real payments)

export type ReadResult = { canRead: true } | { canRead: false; reason: ReadDenyReason };

export async function canReadPamphlet(
  userId: string | null,
  pamphletId: string
): Promise<ReadResult> {
  const pamphlet = await db.pamphlet.findUnique({
    where: { id: pamphletId },
    select: {
      id: true,
      authorId: true,
      hiddenAt: true,
      courseLinks: { select: { courseId: true, course: { select: { price: true } } } },
      sessionLinks: { select: { sessionId: true } },
    },
  });
  if (!pamphlet) return { canRead: false, reason: "NOT_FOUND" };

  const user = userId
    ? await db.user.findUnique({ where: { id: userId }, select: { isAdmin: true } })
    : null;

  if (pamphlet.hiddenAt && pamphlet.authorId !== userId && !user?.isAdmin) {
    // Same rule as GET /pamphlets/[id] (P20): the author and admins still see it.
    return { canRead: false, reason: "NOT_FOUND" };
  }
  if (userId && (pamphlet.authorId === userId || user?.isAdmin)) return { canRead: true };

  // PL-11: a pamphlet attached to a PAID course needs an enrollment in one of
  // its courses. Free-course pamphlets stay public (a free course is open).
  const paidCourseIds = pamphlet.courseLinks
    .filter((link) => link.course.price > 0)
    .map((link) => link.courseId);
  if (paidCourseIds.length > 0) {
    const enrolled = userId
      ? await db.courseEnrollment.findFirst({
          where: { studentId: userId, courseId: { in: paidCourseIds } },
          select: { id: true },
        })
      : null;
    if (!enrolled) return { canRead: false, reason: "COURSE_REQUIRED" };
  }

  // PL-12: session material is readable only by that session's teacher/student.
  if (pamphlet.sessionLinks.length > 0) {
    const sessionIds = pamphlet.sessionLinks.map((link) => link.sessionId);
    const participant = userId
      ? await db.classSession.findFirst({
          where: {
            id: { in: sessionIds },
            OR: [{ studentId: userId }, { teacherId: userId }],
          },
          select: { id: true },
        })
      : null;
    if (!participant) return { canRead: false, reason: "SESSION_REQUIRED" };
  }

  return { canRead: true };
}
