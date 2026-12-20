-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Exam" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "teacherId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "grade" TEXT NOT NULL,
    "stage" TEXT NOT NULL DEFAULT 'متوسطه',
    "subject" TEXT NOT NULL,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "durationMinutes" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Exam_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Exam" ("createdAt", "description", "durationMinutes", "grade", "id", "published", "subject", "teacherId", "title", "updatedAt") SELECT "createdAt", "description", "durationMinutes", "grade", "id", "published", "subject", "teacherId", "title", "updatedAt" FROM "Exam";
DROP TABLE "Exam";
ALTER TABLE "new_Exam" RENAME TO "Exam";
CREATE INDEX "Exam_published_grade_subject_idx" ON "Exam"("published", "grade", "subject");
CREATE INDEX "Exam_teacherId_idx" ON "Exam"("teacherId");
CREATE TABLE "new_InteractiveLesson" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "teacherId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "grade" TEXT NOT NULL,
    "stage" TEXT NOT NULL DEFAULT 'متوسطه',
    "subject" TEXT NOT NULL,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "estimatedMinutes" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "InteractiveLesson_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_InteractiveLesson" ("createdAt", "description", "estimatedMinutes", "grade", "id", "published", "subject", "teacherId", "title", "updatedAt") SELECT "createdAt", "description", "estimatedMinutes", "grade", "id", "published", "subject", "teacherId", "title", "updatedAt" FROM "InteractiveLesson";
DROP TABLE "InteractiveLesson";
ALTER TABLE "new_InteractiveLesson" RENAME TO "InteractiveLesson";
CREATE INDEX "InteractiveLesson_published_grade_subject_idx" ON "InteractiveLesson"("published", "grade", "subject");
CREATE INDEX "InteractiveLesson_teacherId_idx" ON "InteractiveLesson"("teacherId");
CREATE TABLE "new_Pamphlet" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "authorId" TEXT NOT NULL,
    "grade" TEXT NOT NULL,
    "stage" TEXT NOT NULL DEFAULT 'متوسطه',
    "subject" TEXT NOT NULL,
    "chapter" TEXT,
    "teachingMethod" TEXT NOT NULL,
    "difficulty" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
    "forkedFromId" TEXT,
    "hiddenAt" DATETIME,
    "viewCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Pamphlet_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Pamphlet_forkedFromId_fkey" FOREIGN KEY ("forkedFromId") REFERENCES "Pamphlet" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Pamphlet" ("authorId", "chapter", "createdAt", "description", "difficulty", "forkedFromId", "grade", "hiddenAt", "id", "status", "subject", "teachingMethod", "title", "updatedAt", "viewCount") SELECT "authorId", "chapter", "createdAt", "description", "difficulty", "forkedFromId", "grade", "hiddenAt", "id", "status", "subject", "teachingMethod", "title", "updatedAt", "viewCount" FROM "Pamphlet";
DROP TABLE "Pamphlet";
ALTER TABLE "new_Pamphlet" RENAME TO "Pamphlet";
CREATE INDEX "Pamphlet_grade_subject_idx" ON "Pamphlet"("grade", "subject");
CREATE INDEX "Pamphlet_authorId_idx" ON "Pamphlet"("authorId");
CREATE TABLE "new_VideoCourse" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "teacherId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "grade" TEXT NOT NULL,
    "stage" TEXT NOT NULL DEFAULT 'متوسطه',
    "subject" TEXT NOT NULL,
    "level" TEXT,
    "price" INTEGER NOT NULL DEFAULT 0,
    "coverUrl" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "VideoCourse_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_VideoCourse" ("coverUrl", "createdAt", "description", "grade", "id", "level", "price", "status", "subject", "teacherId", "title", "updatedAt") SELECT "coverUrl", "createdAt", "description", "grade", "id", "level", "price", "status", "subject", "teacherId", "title", "updatedAt" FROM "VideoCourse";
DROP TABLE "VideoCourse";
ALTER TABLE "new_VideoCourse" RENAME TO "VideoCourse";
CREATE INDEX "VideoCourse_grade_subject_idx" ON "VideoCourse"("grade", "subject");
CREATE INDEX "VideoCourse_teacherId_idx" ON "VideoCourse"("teacherId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

