-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_PamphletVersion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "pamphletId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "changeSummary" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedAt" DATETIME,
    "approvedById" TEXT,
    CONSTRAINT "PamphletVersion_pamphletId_fkey" FOREIGN KEY ("pamphletId") REFERENCES "Pamphlet" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PamphletVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "PamphletVersion_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_PamphletVersion" ("changeSummary", "content", "createdAt", "createdById", "id", "pamphletId", "versionNumber") SELECT "changeSummary", "content", "createdAt", "createdById", "id", "pamphletId", "versionNumber" FROM "PamphletVersion";
DROP TABLE "PamphletVersion";
ALTER TABLE "new_PamphletVersion" RENAME TO "PamphletVersion";
CREATE INDEX "PamphletVersion_pamphletId_idx" ON "PamphletVersion"("pamphletId");
CREATE UNIQUE INDEX "PamphletVersion_pamphletId_versionNumber_key" ON "PamphletVersion"("pamphletId", "versionNumber");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;


-- PL-07 backfill (ADR-0018; PD-0001 Q2): every existing version was live, so it
-- is approved by its pamphlet's author.
UPDATE "PamphletVersion"
SET "approvedAt" = "createdAt",
    "approvedById" = (SELECT "authorId" FROM "Pamphlet" WHERE "Pamphlet"."id" = "PamphletVersion"."pamphletId");
