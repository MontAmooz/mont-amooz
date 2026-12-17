// Integration tests — P31.1 OCR schema: relations, cascades, constraints.
// No OCR API exists yet, so this file talks to the run's throwaway SQLite DB
// through Prisma directly (the same DB the ephemeral server uses, created by
// tests/global-setup.ts). The path is asserted to be /tmp/oeg-test-*.db before
// any write — the dev DB is never touched.
import { describe, test, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import { PrismaClient } from "@prisma/client";

/** The vitest run owns one throwaway DB; stale DBs from crashed runs may
 * coexist, so pick the most recently written one. */
function throwawayDbPath(): string {
  const dbs = fs
    .readdirSync("/tmp")
    .filter((f) => /^oeg-test-\d+\.db$/.test(f))
    .map((f) => ({ path: `/tmp/${f}`, mtime: fs.statSync(`/tmp/${f}`).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
  if (dbs.length === 0) throw new Error("no /tmp/oeg-test-*.db found — global setup did not run");
  return dbs[0].path;
}

const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

let db: PrismaClient;
const createdPamphletIds: string[] = [];
const createdUserIds: string[] = [];

beforeAll(() => {
  const dbPath = throwawayDbPath();
  expect(dbPath).toMatch(/^\/tmp\/oeg-test-\d+\.db$/);
  db = new PrismaClient({ datasourceUrl: `file:${dbPath}` });
});

afterAll(async () => {
  if (!db) return;
  // Remove leftovers; the DB file itself is discarded by the test teardown.
  await db.pamphlet.deleteMany({ where: { id: { in: createdPamphletIds } } });
  await db.user.deleteMany({ where: { id: { in: createdUserIds } } });
  await db.$disconnect();
});

async function makeUser() {
  const user = await db.user.create({
    data: {
      email: `ocr-schema-${uniq()}@test.local`,
      passwordHash: "not-a-real-hash",
      fullName: "کاربر تست OCR",
    },
  });
  createdUserIds.push(user.id);
  return user;
}

async function makePamphlet(authorId: string) {
  const pamphlet = await db.pamphlet.create({
    data: {
      title: `جزوهٔ OCR ${uniq()}`,
      authorId,
      grade: "دهم",
      subject: "ریاضی",
      teachingMethod: "مفهومی",
      difficulty: "متوسط",
    },
  });
  createdPamphletIds.push(pamphlet.id);
  return pamphlet;
}

async function makeVersion(createdById: string, pamphletId: string) {
  return db.pamphletVersion.create({
    data: { pamphletId, versionNumber: 1, content: "# تست\n\nمحتوا", createdById },
  });
}

async function makeAttachment(uploadedById: string, pamphletId: string, versionId: string) {
  return db.pamphletAttachment.create({
    data: {
      pamphletId,
      versionId,
      fileName: "sample.pdf",
      storageKey: `ocr-schema/${uniq()}.pdf`,
      contentType: "application/pdf",
      sizeBytes: 128,
      uploadedById,
    },
  });
}

async function makeJob(requestedById: string, pamphletId: string, attachmentId?: string) {
  return db.ocrJob.create({ data: { attachmentId, pamphletId, requestedById } });
}

// P58: these tests inspect the throwaway SQLite file directly; skipped on a PostgreSQL run (TEST_DATABASE_URL).
const suite = process.env.TEST_DATABASE_URL ? describe.skip : describe;

suite("OCR schema (P31.1)", () => {
  test("job, page and draft rows get the documented defaults", async () => {
    const user = await makeUser();
    const pamphlet = await makePamphlet(user.id);
    const version = await makeVersion(user.id, pamphlet.id);
    const attachment = await makeAttachment(user.id, pamphlet.id, version.id);

    const job = await makeJob(user.id, pamphlet.id, attachment.id);
    expect(job.status).toBe("QUEUED");
    expect(job.sourceType).toBe("ATTACHMENT");
    expect(job.engineId).toBe("auto");
    expect(job.engineVersion).toBeNull();
    expect(job.attempts).toBe(0);
    expect(job.maxAttempts).toBe(3);
    expect(job.nextAttemptAt).toBeInstanceOf(Date);
    expect(job.leaseExpiresAt).toBeNull();
    expect(job.leaseToken).toBeNull();
    expect(job.workerId).toBeNull();
    expect(job.cancelRequestedAt).toBeNull();
    expect(job.pagesDone).toBe(0);
    expect(job.progress).toBe(0);

    const page = await db.ocrPage.create({ data: { jobId: job.id, pageNumber: 1 } });
    expect(page.status).toBe("PENDING");
    expect(page.blocks).toBeNull();
    expect(page.confidence).toBeNull();

    const draft = await db.ocrDraft.create({ data: { jobId: job.id, pamphletId: pamphlet.id } });
    expect(draft.status).toBe("DRAFT");
    expect(draft.revision).toBe(0);
    expect(draft.markdown).toBe("");
    expect(draft.partial).toBe(false);
    expect(draft.lowConfidenceCount).toBe(0);
    expect(draft.warningCount).toBe(0);
    expect(draft.baseVersionId).toBeNull();
    expect(draft.baseVersionNumber).toBeNull();
    expect(draft.sourceVersionId).toBeNull();
    expect(draft.appliedVersionId).toBeNull();
    expect(draft.approvedAt).toBeNull();
  });

  test("(jobId, pageNumber) is unique per job", async () => {
    const user = await makeUser();
    const pamphlet = await makePamphlet(user.id);
    const job = await makeJob(user.id, pamphlet.id);

    await db.ocrPage.create({ data: { jobId: job.id, pageNumber: 1 } });
    await expect(
      db.ocrPage.create({ data: { jobId: job.id, pageNumber: 1 } })
    ).rejects.toMatchObject({ code: "P2002" });

    // Another page number (and the same number on another job) is fine.
    const second = await db.ocrPage.create({ data: { jobId: job.id, pageNumber: 2 } });
    expect(second.pageNumber).toBe(2);
    const otherJob = await makeJob(user.id, pamphlet.id);
    const firstOnOther = await db.ocrPage.create({
      data: { jobId: otherJob.id, pageNumber: 1 },
    });
    expect(firstOnOther.jobId).toBe(otherJob.id);
  });

  test("deleting the attachment cascades to job, pages and draft", async () => {
    const user = await makeUser();
    const pamphlet = await makePamphlet(user.id);
    const version = await makeVersion(user.id, pamphlet.id);
    const attachment = await makeAttachment(user.id, pamphlet.id, version.id);
    const job = await makeJob(user.id, pamphlet.id, attachment.id);
    await db.ocrPage.create({ data: { jobId: job.id, pageNumber: 1 } });
    await db.ocrDraft.create({ data: { jobId: job.id, pamphletId: pamphlet.id } });

    await db.pamphletAttachment.delete({ where: { id: attachment.id } });

    expect(await db.ocrJob.findUnique({ where: { id: job.id } })).toBeNull();
    expect(await db.ocrPage.count({ where: { jobId: job.id } })).toBe(0);
    expect(await db.ocrDraft.findUnique({ where: { jobId: job.id } })).toBeNull();
  });

  test("deleting the pamphlet cascades to jobs, pages and drafts", async () => {
    const user = await makeUser();
    const pamphlet = await makePamphlet(user.id);
    const job = await makeJob(user.id, pamphlet.id);
    await db.ocrPage.create({ data: { jobId: job.id, pageNumber: 1 } });
    await db.ocrDraft.create({ data: { jobId: job.id, pamphletId: pamphlet.id } });

    await db.pamphlet.delete({ where: { id: pamphlet.id } });

    expect(await db.ocrJob.findUnique({ where: { id: job.id } })).toBeNull();
    expect(await db.ocrPage.count({ where: { jobId: job.id } })).toBe(0);
    expect(await db.ocrDraft.findUnique({ where: { jobId: job.id } })).toBeNull();
  });

  test("upload ownership is bound to the uploader and cascades on user delete", async () => {
    const owner = await makeUser();
    const other = await makeUser();
    const storageKey = `ocr-schema/upload-${uniq()}.png`;
    const uploadData = {
      storageKey,
      fileName: "page.png",
      contentType: "image/png",
      sizeBytes: 64,
    };

    const upload = await db.ocrUpload.create({ data: { ...uploadData, userId: owner.id } });
    expect(upload.userId).toBe(owner.id);
    expect(upload.consumedByJobId).toBeNull();

    // Ownership is read through the row, not guessed from the storage key.
    const owned = await db.ocrUpload.findUniqueOrThrow({
      where: { storageKey },
      include: { user: true },
    });
    expect(owned.user.id).toBe(owner.id);

    // The storage key is unique across uploads.
    await expect(
      db.ocrUpload.create({ data: { ...uploadData, userId: other.id } })
    ).rejects.toMatchObject({ code: "P2002" });

    await db.user.delete({ where: { id: owner.id } });
    expect(await db.ocrUpload.findUnique({ where: { storageKey } })).toBeNull();
  });
});
