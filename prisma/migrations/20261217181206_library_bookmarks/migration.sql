-- CreateTable
CREATE TABLE "LibraryEntry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "pamphletId" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "sourceId" TEXT,
    "addedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastOpenedAt" DATETIME,
    CONSTRAINT "LibraryEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LibraryEntry_pamphletId_fkey" FOREIGN KEY ("pamphletId") REFERENCES "Pamphlet" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Bookmark" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "pamphletId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Bookmark_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Bookmark_pamphletId_fkey" FOREIGN KEY ("pamphletId") REFERENCES "Pamphlet" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "LibraryEntry_userId_lastOpenedAt_idx" ON "LibraryEntry"("userId", "lastOpenedAt");

-- CreateIndex
CREATE INDEX "LibraryEntry_pamphletId_idx" ON "LibraryEntry"("pamphletId");

-- CreateIndex
CREATE UNIQUE INDEX "LibraryEntry_userId_pamphletId_key" ON "LibraryEntry"("userId", "pamphletId");

-- CreateIndex
CREATE INDEX "Bookmark_pamphletId_idx" ON "Bookmark"("pamphletId");

-- CreateIndex
CREATE UNIQUE INDEX "Bookmark_userId_pamphletId_key" ON "Bookmark"("userId", "pamphletId");
