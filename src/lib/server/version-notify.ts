// PL-13 (ADR-0018/0019, owner decision 2026-12-17) — when a version becomes
// approved, the users who bookmarked the pamphlet get one notification.
// Best-effort like every notification: a failure must never break publishing.
import { db } from "@/lib/db";
import { notify } from "@/lib/server/notify";
import { logger } from "@/lib/server/logger";

export async function notifyBookmarkersOfApprovedVersion(input: {
  pamphletId: string;
  pamphletTitle: string;
  versionNumber: number;
  actorId: string;
}): Promise<void> {
  try {
    // Bookmarkers are the notification audience (owner decision). notify()
    // skips the actor, so an author who bookmarked their own pamphlet is safe.
    const bookmarks = await db.bookmark.findMany({
      where: { pamphletId: input.pamphletId },
      select: { userId: true },
    });
    for (const { userId } of bookmarks) {
      await notify({
        userId,
        actorId: input.actorId,
        type: "PAMPHLET_VERSION_PUBLISHED",
        title: "نسخهٔ جدید جزوه",
        body: `«${input.pamphletTitle}» نسخهٔ ${input.versionNumber} را منتشر کرد`,
        linkUrl: `#/pamphlet/${input.pamphletId}`,
        relatedId: input.pamphletId,
        relatedType: "pamphlet",
      });
    }
    logger.info("version.notify_bookmarkers", {
      pamphletId: input.pamphletId,
      versionNumber: input.versionNumber,
      recipients: bookmarks.length,
    });
  } catch (error) {
    logger.warn("version.notify_bookmarkers_failed", {
      pamphletId: input.pamphletId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
