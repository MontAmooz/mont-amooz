-- CreateTable
CREATE TABLE "PamphletFeedback" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "pamphletId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "questionKey" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "evidence" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PamphletFeedback_pamphletId_fkey" FOREIGN KEY ("pamphletId") REFERENCES "Pamphlet" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PamphletFeedback_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PamphletSuggestion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "pamphletId" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "proposedValue" TEXT NOT NULL,
    "validVoteCount" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "resolvedAt" DATETIME,
    "resolvedById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PamphletSuggestion_pamphletId_fkey" FOREIGN KEY ("pamphletId") REFERENCES "Pamphlet" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Pamphlet" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "authorId" TEXT NOT NULL,
    "grade" TEXT NOT NULL,
    "stage" TEXT NOT NULL DEFAULT 'متوسطه',
    "subject" TEXT,
    "chapter" TEXT,
    "teachingMethod" TEXT,
    "difficulty" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
    "forkedFromId" TEXT,
    "hiddenAt" DATETIME,
    "viewCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Pamphlet_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Pamphlet_forkedFromId_fkey" FOREIGN KEY ("forkedFromId") REFERENCES "Pamphlet" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Pamphlet" ("authorId", "chapter", "createdAt", "description", "difficulty", "forkedFromId", "grade", "hiddenAt", "id", "stage", "status", "subject", "teachingMethod", "title", "updatedAt", "viewCount") SELECT "authorId", "chapter", "createdAt", "description", "difficulty", "forkedFromId", "grade", "hiddenAt", "id", "stage", "status", "subject", "teachingMethod", "title", "updatedAt", "viewCount" FROM "Pamphlet";
DROP TABLE "Pamphlet";
ALTER TABLE "new_Pamphlet" RENAME TO "Pamphlet";
CREATE INDEX "Pamphlet_grade_subject_idx" ON "Pamphlet"("grade", "subject");
CREATE INDEX "Pamphlet_authorId_idx" ON "Pamphlet"("authorId");
CREATE TABLE "new_User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "title" TEXT,
    "bio" TEXT,
    "expertise" TEXT,
    "role" TEXT NOT NULL DEFAULT 'معلم',
    "isAdmin" BOOLEAN NOT NULL DEFAULT false,
    "suspendedAt" DATETIME,
    "sessionVersion" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "feedbackCount" INTEGER NOT NULL DEFAULT 0
);
INSERT INTO "new_User" ("bio", "createdAt", "email", "expertise", "fullName", "id", "isAdmin", "passwordHash", "role", "sessionVersion", "suspendedAt", "title", "updatedAt") SELECT "bio", "createdAt", "email", "expertise", "fullName", "id", "isAdmin", "passwordHash", "role", "sessionVersion", "suspendedAt", "title", "updatedAt" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "PamphletFeedback_pamphletId_idx" ON "PamphletFeedback"("pamphletId");

-- CreateIndex
CREATE INDEX "PamphletFeedback_userId_updatedAt_idx" ON "PamphletFeedback"("userId", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PamphletFeedback_pamphletId_userId_questionKey_key" ON "PamphletFeedback"("pamphletId", "userId", "questionKey");

-- CreateIndex
CREATE INDEX "PamphletSuggestion_status_idx" ON "PamphletSuggestion"("status");

-- CreateIndex
CREATE UNIQUE INDEX "PamphletSuggestion_pamphletId_field_key" ON "PamphletSuggestion"("pamphletId", "field");

