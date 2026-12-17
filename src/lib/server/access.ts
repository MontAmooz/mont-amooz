// PL-05 (ADR-0019) — the single source of truth for "may this user read this
// pamphlet". The library list, the reader and signed-URL issuance must all use
// it so the rule can never diverge between routes.
import { db } from "@/lib/db";

export type ReadDenyReason =
  | "NOT_FOUND" // missing, or hidden from strangers (same 404 as GET /pamphlets/[id])
  | "COURSE_REQUIRED" // reserved: course-gated pamphlet without an active enrollment (PL-11)
  | "PURCHASE_REQUIRED"; // reserved: paid pamphlet without an entitlement (after real payments)

export type ReadResult = { canRead: true } | { canRead: false; reason: ReadDenyReason };

export async function canReadPamphlet(
  userId: string | null,
  pamphletId: string
): Promise<ReadResult> {
  const pamphlet = await db.pamphlet.findUnique({
    where: { id: pamphletId },
    select: { id: true, authorId: true, hiddenAt: true },
  });
  if (!pamphlet) return { canRead: false, reason: "NOT_FOUND" };

  if (pamphlet.hiddenAt) {
    // Same rule as GET /pamphlets/[id] (P20): the author and admins still see it.
    if (!userId) return { canRead: false, reason: "NOT_FOUND" };
    const user = await db.user.findUnique({ where: { id: userId }, select: { isAdmin: true } });
    if (pamphlet.authorId !== userId && !user?.isAdmin) {
      return { canRead: false, reason: "NOT_FOUND" };
    }
  }

  // Course gating (PL-11) and paid entitlements plug in here later without
  // touching any caller.
  return { canRead: true };
}
