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

/**
 * Batch form of the same rule: one decision per pamphlet in a bounded number
 * of queries, so list endpoints never scale queries with their page size.
 * `canReadPamphlet` is the single-entry wrapper below — both paths run this
 * code, so the rule cannot diverge between list and detail surfaces.
 */
export async function canReadPamphlets(
  userId: string | null,
  pamphletIds: string[]
): Promise<Map<string, ReadResult>> {
  const ids = [...new Set(pamphletIds)];
  const decisions = new Map<string, ReadResult>();
  if (ids.length === 0) return decisions;

  // Chunked: SQLite caps bound parameters, and a big library list must not
  // turn into a failed `IN` clause.
  const CHUNK = 500;
  const pamphlets: Array<{
    id: string;
    authorId: string;
    hiddenAt: Date | null;
    courseLinks: Array<{ courseId: string; course: { price: number } }>;
    sessionLinks: Array<{ sessionId: string }>;
  }> = [];
  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = await db.pamphlet.findMany({
      where: { id: { in: ids.slice(i, i + CHUNK) } },
      select: {
        id: true,
        authorId: true,
        hiddenAt: true,
        courseLinks: { select: { courseId: true, course: { select: { price: true } } } },
        sessionLinks: { select: { sessionId: true } },
      },
    });
    pamphlets.push(...chunk);
  }
  const found = new Set(pamphlets.map((p) => p.id));
  for (const id of ids) {
    if (!found.has(id)) decisions.set(id, { canRead: false, reason: "NOT_FOUND" });
  }
  if (pamphlets.length === 0) return decisions; // nothing left to decide (404 path)

  const user = userId
    ? await db.user.findUnique({ where: { id: userId }, select: { isAdmin: true } })
    : null;
  const isAdmin = user?.isAdmin ?? false;

  // Enrollment/participation lookups only when some pamphlet needs them, and
  // only once for the whole batch (the single-entry rule did them per call).
  const needsEnrollment = pamphlets.some((p) => p.courseLinks.some((l) => l.course.price > 0));
  const needsParticipation = pamphlets.some((p) => p.sessionLinks.length > 0);
  const [enrolledCourseIds, participantSessionIds] = await Promise.all([
    userId && needsEnrollment
      ? db.courseEnrollment
          .findMany({ where: { studentId: userId }, select: { courseId: true } })
          .then((rows) => new Set(rows.map((r) => r.courseId)))
      : Promise.resolve(null),
    userId && needsParticipation
      ? db.classSession
          .findMany({ where: { OR: [{ studentId: userId }, { teacherId: userId }] }, select: { id: true } })
          .then((rows) => new Set(rows.map((r) => r.id)))
      : Promise.resolve(null),
  ]);

  for (const p of pamphlets) {
    if (p.hiddenAt && p.authorId !== userId && !isAdmin) {
      // Same rule as GET /pamphlets/[id] (P20): the author and admins still see it.
      decisions.set(p.id, { canRead: false, reason: "NOT_FOUND" });
      continue;
    }
    if (userId && (p.authorId === userId || isAdmin)) {
      decisions.set(p.id, { canRead: true });
      continue;
    }

    // PL-11: a pamphlet attached to a PAID course needs an enrollment in one of
    // its courses. Free-course pamphlets stay public (a free course is open).
    const paidCourseIds = p.courseLinks.filter((l) => l.course.price > 0).map((l) => l.courseId);
    if (paidCourseIds.length > 0) {
      const enrolled =
        enrolledCourseIds !== null && paidCourseIds.some((id) => enrolledCourseIds.has(id));
      if (!enrolled) {
        decisions.set(p.id, { canRead: false, reason: "COURSE_REQUIRED" });
        continue;
      }
    }

    // PL-12: session material is readable only by that session's teacher/student.
    if (p.sessionLinks.length > 0) {
      const participant =
        participantSessionIds !== null &&
        p.sessionLinks.some((l) => participantSessionIds.has(l.sessionId));
      if (!participant) {
        decisions.set(p.id, { canRead: false, reason: "SESSION_REQUIRED" });
        continue;
      }
    }

    decisions.set(p.id, { canRead: true });
  }
  return decisions;
}

export async function canReadPamphlet(
  userId: string | null,
  pamphletId: string
): Promise<ReadResult> {
  const decisions = await canReadPamphlets(userId, [pamphletId]);
  return decisions.get(pamphletId) ?? { canRead: false, reason: "NOT_FOUND" };
}
