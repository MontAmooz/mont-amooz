-- CreateTable
CREATE TABLE "CoursePamphlet" (
    "courseId" TEXT NOT NULL,
    "pamphletId" TEXT NOT NULL,
    "addedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("courseId", "pamphletId"),
    CONSTRAINT "CoursePamphlet_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "VideoCourse" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CoursePamphlet_pamphletId_fkey" FOREIGN KEY ("pamphletId") REFERENCES "Pamphlet" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SessionPamphlet" (
    "sessionId" TEXT NOT NULL,
    "pamphletId" TEXT NOT NULL,
    "addedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("sessionId", "pamphletId"),
    CONSTRAINT "SessionPamphlet_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "ClassSession" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SessionPamphlet_pamphletId_fkey" FOREIGN KEY ("pamphletId") REFERENCES "Pamphlet" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "CoursePamphlet_pamphletId_idx" ON "CoursePamphlet"("pamphletId");

-- CreateIndex
CREATE INDEX "SessionPamphlet_pamphletId_idx" ON "SessionPamphlet"("pamphletId");
