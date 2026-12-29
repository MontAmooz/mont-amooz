-- CreateTable
CREATE TABLE "PamphletEditSuggestion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "pamphletId" TEXT NOT NULL,
    "baseVersionId" TEXT NOT NULL,
    "baseVersionNumber" INTEGER NOT NULL,
    "createdById" TEXT NOT NULL,
    "selectedText" TEXT NOT NULL,
    "suggestedText" TEXT NOT NULL,
    "note" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "decidedById" TEXT,
    "decidedAt" DATETIME,
    "autoApplied" BOOLEAN NOT NULL DEFAULT false,
    "appliedVersionId" TEXT,
    "endorseCount" INTEGER NOT NULL DEFAULT 0,
    "opposeCount" INTEGER NOT NULL DEFAULT 0,
    "deadlineAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PamphletEditSuggestion_pamphletId_fkey" FOREIGN KEY ("pamphletId") REFERENCES "Pamphlet" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PamphletEditSuggestion_baseVersionId_fkey" FOREIGN KEY ("baseVersionId") REFERENCES "PamphletVersion" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PamphletEditSuggestion_appliedVersionId_fkey" FOREIGN KEY ("appliedVersionId") REFERENCES "PamphletVersion" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "PamphletEditSuggestion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "PamphletEditSuggestion_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PamphletEditSuggestionVote" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "suggestionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PamphletEditSuggestionVote_suggestionId_fkey" FOREIGN KEY ("suggestionId") REFERENCES "PamphletEditSuggestion" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PamphletEditSuggestionVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "PamphletEditSuggestion_pamphletId_status_idx" ON "PamphletEditSuggestion"("pamphletId", "status");

-- CreateIndex
CREATE INDEX "PamphletEditSuggestion_status_deadlineAt_idx" ON "PamphletEditSuggestion"("status", "deadlineAt");

-- CreateIndex
CREATE INDEX "PamphletEditSuggestion_createdById_idx" ON "PamphletEditSuggestion"("createdById");

-- CreateIndex
CREATE INDEX "PamphletEditSuggestionVote_suggestionId_idx" ON "PamphletEditSuggestionVote"("suggestionId");

-- CreateIndex
CREATE UNIQUE INDEX "PamphletEditSuggestionVote_suggestionId_userId_key" ON "PamphletEditSuggestionVote"("suggestionId", "userId");

