// PL-13 (ADR-0018/0019, owner decision 2026-12-17) — when a version becomes
// approved, the users who bookmarked the pamphlet get one notification.
// Best-effort like every notification: a failure must never break publishing.
import { db } from "@/lib/db";
import { logger } from "@/lib/server/logger";

export async function notifyBookmarkersOfApprovedVersion(input: {
  pamphletId: string;
  pamphletTitle: string;
  versionNumber: number;
  /** Who triggered the version — dropped from the audience (self-notify).
   * Undefined for the system actor (e.g. the ADR-0028 deadline sweep). */
  actorId?: string;
}): Promise<void> {
  try {
    // Bookmarkers are the notification audience (owner decision). Self-
    // notification is dropped here, exactly like notify() would.
    const bookmarks = await db.bookmark.findMany({
      where: { pamphletId: input.pamphletId },
      select: { userId: true },
    });
    const recipients = bookmarks.filter((b) => b.userId !== input.actorId);
    // One INSERT per chunk instead of one round trip per bookmarker: publishing
    // must not slow down with the audience size. Chunked because SQLite caps
    // bound parameters (500 rows × 8 columns stays well under the limit).
    const CHUNK = 500;
    for (let i = 0; i < recipients.length; i += CHUNK) {
      const chunk = recipients.slice(i, i + CHUNK);
      await db.notification.createMany({
        data: chunk.map(({ userId }) => ({
          userId,
          type: "PAMPHLET_VERSION_PUBLISHED",
          title: "نسخهٔ جدید جزوه",
          body: `«${input.pamphletTitle}» نسخهٔ ${input.versionNumber} را منتشر کرد`,
          linkUrl: `#/pamphlet/${input.pamphletId}`,
          relatedId: input.pamphletId,
          relatedType: "pamphlet",
        })),
      });
    }
    logger.info("version.notify_bookmarkers", {
      pamphletId: input.pamphletId,
      versionNumber: input.versionNumber,
      recipients: recipients.length,
    });
  } catch (error) {
    logger.warn("version.notify_bookmarkers_failed", {
      pamphletId: input.pamphletId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
