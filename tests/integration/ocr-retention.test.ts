// Integration tests — P38 OCR retention sweep (design §2.3).
// sweepOcrRetention() is driven in-process against the run's throwaway SQLite DB
// with an injected storage stub, so storage.ts/UPLOADS_DIR are never imported.
// The DB path is asserted to be /tmp/oeg-test-*.db before any write.
import { describe, test, expect, beforeAll, afterAll, afterEach, beforeEach } from "vitest";
import fs from "node:fs";
import { PrismaClient } from "@prisma/client";
import { FakeOcrEngine } from "../../src/lib/ocr/engines/fake";
import { runOnce } from "../../src/lib/ocr/worker/run";
import {
  sweepOcrRetention,
  type OcrRetentionSchedule,
} from "../../src/lib/ocr/worker/retention";
import type { OcrWorkerStorage } from "../../src/lib/ocr/worker/source";

/** The vitest run owns one throwaway DB; stale DBs from crashed runs may
 * coexist, so pick the most recently written one (same rule as ocr-schema). */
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
const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

let db: PrismaClient;
const createdUserIds: string[] = [];
const createdPamphletIds: string[] = [];
let jobIds: string[] = [];
const files = new Map<string, Buffer>();
const deletedFiles: string[] = [];

const storage: OcrWorkerStorage = {
  async readFile(key) {
    const data = files.get(key);
    if (!data) throw new Error(`ENOENT: ${key}`);
    return data;
  },
  async deleteFile(key) {
    deletedFiles.push(key);
    files.delete(key);
  },
};

beforeAll(async () => {
  const dbPath = throwawayDbPath();
  expect(dbPath).toMatch(/^\/tmp\/oeg-test-\d+\.db$/);
  // One connection so the per-connection SQLite pragmas apply to every write.
  db = new PrismaClient({ datasourceUrl: `file:${dbPath}?connection_limit=1` });
  await db.$queryRawUnsafe("PRAGMA busy_timeout=5000");
  await db.$queryRawUnsafe("PRAGMA journal_mode=WAL");
});

beforeEach(async () => {
  // Files run sequentially on one shared DB: park anything a previous file left
  // active so runOnce() can only claim this test's job.
  await db.ocrJob.updateMany({
    where: { status: { in: ["QUEUED", "RUNNING"] } },
    data: { status: "CANCELLED", workerId: null, leaseToken: null, leaseExpiresAt: null },
  });
});

afterEach(async () => {
  if (!db) return;
  await db.ocrJob.deleteMany({ where: { id: { in: jobIds } } });
  await db.ocrUpload.deleteMany({ where: { userId: { in: createdUserIds } } });
  jobIds = [];
  files.clear();
  deletedFiles.length = 0;
});

afterAll(async () => {
  if (!db) return;
  await db.ocrUpload.deleteMany({ where: { userId: { in: createdUserIds } } });
  await db.pamphlet.deleteMany({ where: { id: { in: createdPamphletIds } } });
  await db.user.deleteMany({ where: { id: { in: createdUserIds } } });
  await db.$disconnect();
});

// ---------- fixtures ----------

async function makeUser() {
  const user = await db.user.create({
    data: {
      email: `ocr-retention-${uniq()}@test.local`,
      passwordHash: "not-a-real-hash",
      fullName: "کاربر تست نگهداری",
    },
  });
  createdUserIds.push(user.id);
  return user;
}

async function makePamphlet(authorId: string) {
  const pamphlet = await db.pamphlet.create({
    data: {
      title: `جزوهٔ نگهداری ${uniq()}`,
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

async function makeUpload(opts: { createdAt?: Date; consumedByJobId?: string | null } = {}) {
  const user = await makeUser();
  const storageKey = `retention-${uniq()}.png`;
  files.set(storageKey, Buffer.from("upload-bytes"));
  const upload = await db.ocrUpload.create({
    data: {
      userId: user.id,
      storageKey,
      fileName: "page.png",
      contentType: "image/png",
      sizeBytes: 12,
      consumedByJobId: opts.consumedByJobId ?? null,
      ...(opts.createdAt ? { createdAt: opts.createdAt } : {}),
    },
  });
  return { upload, storageKey };
}

async function makeRetentionJob(
  opts: {
    status?: string;
    finishedAt?: Date;
    draftStatus?: string;
    draftUpdatedAt?: Date;
    withPage?: boolean;
  } = {}
) {
  const user = await makeUser();
  const pamphlet = await makePamphlet(user.id);
  const storageKey = `retention-job-${uniq()}.png`;
  files.set(storageKey, Buffer.from("source-bytes"));
  const job = await db.ocrJob.create({
    data: {
      sourceType: "UPLOAD",
      storageKey,
      pamphletId: pamphlet.id,
      requestedById: user.id,
      status: opts.status ?? "FAILED",
      finishedAt: opts.finishedAt ?? null,
    },
  });
  jobIds.push(job.id);
  const draft = await db.ocrDraft.create({
    data: {
      jobId: job.id,
      pamphletId: pamphlet.id,
      status: opts.draftStatus ?? "DRAFT",
      ...(opts.draftUpdatedAt ? { updatedAt: opts.draftUpdatedAt } : {}),
    },
  });
  const upload = await db.ocrUpload.create({
    data: {
      userId: user.id,
      storageKey,
      fileName: "source.png",
      contentType: "image/png",
      sizeBytes: 8,
      consumedByJobId: job.id,
    },
  });
  if (opts.withPage) {
    await db.ocrPage.create({ data: { jobId: job.id, pageNumber: 1, status: "DONE" } });
  }
  return { job, draft, upload, storageKey };
}

// ---------- tests ----------

// P58: these tests inspect the throwaway SQLite file directly; skipped on a PostgreSQL run (TEST_DATABASE_URL).
const suite = process.env.TEST_DATABASE_URL ? describe.skip : describe;

suite("OCR retention sweep (P38)", () => {
  test("deletes an expired unconsumed upload (row + file) and keeps a recent one", async () => {
    const old = await makeUpload({ createdAt: new Date(Date.now() - 25 * HOUR) });
    const recent = await makeUpload();

    const result = await sweepOcrRetention({ db, storage, now: new Date() });
    expect(result.expiredUploads).toBe(1);
    expect(await db.ocrUpload.findUnique({ where: { id: old.upload.id } })).toBeNull();
    expect(await db.ocrUpload.findUnique({ where: { id: recent.upload.id } })).not.toBeNull();
    expect(deletedFiles).toContain(old.storageKey);
    expect(deletedFiles).not.toContain(recent.storageKey);
  });

  test("deletes a consumed upload whose job is gone and keeps one bound to a live job", async () => {
    const orphan = await makeUpload({ consumedByJobId: "job-that-is-gone" });
    const { job } = await makeRetentionJob({ status: "SUCCEEDED", draftStatus: "APPLIED" });
    const live = await makeUpload({ consumedByJobId: job.id });

    const result = await sweepOcrRetention({ db, storage, now: new Date() });
    expect(result.orphanUploads).toBe(1);
    expect(await db.ocrUpload.findUnique({ where: { id: orphan.upload.id } })).toBeNull();
    expect(await db.ocrUpload.findUnique({ where: { id: live.upload.id } })).not.toBeNull();
    expect(deletedFiles).toContain(orphan.storageKey);
  });

  test("deletes an old terminal job with its pages, draft and source file", async () => {
    const old = new Date(Date.now() - 31 * DAY);
    const { job, storageKey } = await makeRetentionJob({
      status: "FAILED",
      finishedAt: old,
      draftUpdatedAt: old,
      withPage: true,
    });

    const result = await sweepOcrRetention({ db, storage, now: new Date() });
    expect(result.jobs).toBeGreaterThanOrEqual(1);
    expect(await db.ocrJob.findUnique({ where: { id: job.id } })).toBeNull();
    expect(await db.ocrPage.count({ where: { jobId: job.id } })).toBe(0);
    expect(await db.ocrDraft.count({ where: { jobId: job.id } })).toBe(0);
    expect(deletedFiles).toContain(storageKey);
  });

  test("never deletes an APPLIED draft or its job, and recent rows stay", async () => {
    const old = new Date(Date.now() - 40 * DAY);
    const applied = await makeRetentionJob({
      status: "FAILED",
      finishedAt: old,
      draftStatus: "APPLIED",
      draftUpdatedAt: old,
      withPage: true,
    });
    const recent = await makeRetentionJob({ status: "FAILED", finishedAt: new Date() });

    await sweepOcrRetention({ db, storage, now: new Date() });
    expect(await db.ocrJob.findUnique({ where: { id: applied.job.id } })).not.toBeNull();
    expect(await db.ocrDraft.findUnique({ where: { jobId: applied.job.id } })).not.toBeNull();
    expect(await db.ocrPage.count({ where: { jobId: applied.job.id } })).toBe(1);
    expect(await db.ocrUpload.findUnique({ where: { id: applied.upload.id } })).not.toBeNull();
    expect(await db.ocrJob.findUnique({ where: { id: recent.job.id } })).not.toBeNull();
    expect(deletedFiles).not.toContain(applied.storageKey);
  });

  test("deletes discarded drafts after 30 days and stale drafts after 90", async () => {
    const discarded = await makeRetentionJob({
      status: "SUCCEEDED",
      draftStatus: "DISCARDED",
      draftUpdatedAt: new Date(Date.now() - 31 * DAY),
    });
    const stale = await makeRetentionJob({
      status: "SUCCEEDED",
      draftStatus: "DRAFT",
      draftUpdatedAt: new Date(Date.now() - 91 * DAY),
    });
    const fresh = await makeRetentionJob({ status: "SUCCEEDED", draftStatus: "DRAFT" });

    await sweepOcrRetention({ db, storage, now: new Date() });
    expect(await db.ocrJob.findUnique({ where: { id: discarded.job.id } })).toBeNull();
    expect(await db.ocrJob.findUnique({ where: { id: stale.job.id } })).toBeNull();
    expect(await db.ocrJob.findUnique({ where: { id: fresh.job.id } })).not.toBeNull();
  });

  test("runOnce runs retention on idle ticks at most once per interval", async () => {
    const schedule: OcrRetentionSchedule = { intervalMs: HOUR };
    const run = () =>
      runOnce({
        db,
        engine: new FakeOcrEngine(),
        storage,
        workerId: "worker-retention",
        retention: schedule,
      });

    const first = await makeUpload({ createdAt: new Date(Date.now() - 25 * HOUR) });
    expect((await run()).kind).toBe("IDLE");
    expect(schedule.lastRunAt).toBeInstanceOf(Date);
    expect(await db.ocrUpload.findUnique({ where: { id: first.upload.id } })).toBeNull();

    // Same schedule, still inside the hour: the sweep is skipped.
    const second = await makeUpload({ createdAt: new Date(Date.now() - 25 * HOUR) });
    await run();
    expect(await db.ocrUpload.findUnique({ where: { id: second.upload.id } })).not.toBeNull();

    // One hour later the next idle tick sweeps again.
    schedule.lastRunAt = new Date(Date.now() - 2 * HOUR);
    await run();
    expect(await db.ocrUpload.findUnique({ where: { id: second.upload.id } })).toBeNull();
  });
});
