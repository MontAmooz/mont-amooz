// Integration tests — P31.3 OCR worker skeleton.
// runOnce() is driven in-process against the run's throwaway SQLite DB with the
// deterministic fake engine and an injected storage stub (design §11.2), so the
// worker never touches the dev DB and storage.ts/UPLOADS_DIR are not imported.
// The DB path is asserted to be /tmp/oeg-test-*.db before any write.
import { describe, test, expect, beforeAll, afterAll, afterEach, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import sharp from "sharp";
import { OcrEngineError, type OcrEngine, type OcrPageInput } from "../../src/lib/ocr/engine";
import { OCR_MAX_MARKDOWN_BYTES } from "../../src/lib/ocr/constants";
import { FakeOcrEngine } from "../../src/lib/ocr/engines/fake";
import type { OcrPageResult } from "../../src/lib/ocr/types";
import { claimNextOcrJob } from "../../src/lib/ocr/worker/claim";
import { runOnce } from "../../src/lib/ocr/worker/run";
import type { OcrWorkerStorage } from "../../src/lib/ocr/worker/source";
import {
  findExpiredLeases,
  requeueExpiredLease,
  sweepExpiredLeases,
} from "../../src/lib/ocr/worker/sweeper";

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

let db: PrismaClient;
const createdUserIds: string[] = [];
const createdPamphletIds: string[] = [];
let jobIds: string[] = [];
const files = new Map<string, Buffer>();

/** Storage stub: no UPLOADS_DIR, no storage.ts import (design §11.2). */
const storage: OcrWorkerStorage = {
  async readFile(key) {
    const data = files.get(key);
    if (!data) throw new Error(`ENOENT: ${key}`);
    return data;
  },
  async deleteFile(key) {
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
  jobIds = [];
  files.clear();
});

afterAll(async () => {
  if (!db) return;
  await db.ocrUpload.deleteMany({ where: { userId: { in: createdUserIds } } });
  await db.pamphlet.deleteMany({ where: { id: { in: createdPamphletIds } } });
  await db.user.deleteMany({ where: { id: { in: createdUserIds } } });
  await db.$disconnect();
});

// ---------- fixtures ----------

const TEXT_TWO_PAGES = Buffer.from("صفحهٔ یک\fصفحهٔ دو");

async function makeUser() {
  const user = await db.user.create({
    data: {
      email: `ocr-worker-${uniq()}@test.local`,
      passwordHash: "not-a-real-hash",
      fullName: "کاربر تست کارگر",
    },
  });
  createdUserIds.push(user.id);
  return user;
}

async function makePamphlet(authorId: string) {
  const pamphlet = await db.pamphlet.create({
    data: {
      title: `جزوهٔ کارگر ${uniq()}`,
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

/** One UPLOAD job + its draft, over an in-memory source file. */
async function makeJob(
  opts: { body?: Buffer; contentType?: string; maxAttempts?: number } = {}
) {
  const user = await makeUser();
  const pamphlet = await makePamphlet(user.id);
  const body = opts.body ?? TEXT_TWO_PAGES;
  const storageKey = `worker-${uniq()}.txt`;
  files.set(storageKey, body);
  await db.ocrUpload.create({
    data: {
      userId: user.id,
      storageKey,
      fileName: "source.txt",
      contentType: opts.contentType ?? "text/plain",
      sizeBytes: body.length,
    },
  });
  const job = await db.ocrJob.create({
    data: {
      sourceType: "UPLOAD",
      storageKey,
      pamphletId: pamphlet.id,
      requestedById: user.id,
      maxAttempts: opts.maxAttempts ?? 3,
    },
  });
  await db.ocrDraft.create({ data: { jobId: job.id, pamphletId: pamphlet.id } });
  jobIds.push(job.id);
  return { jobId: job.id, userId: user.id, pamphletId: pamphlet.id };
}

function baseEngine(recognizePage: (input: OcrPageInput) => Promise<OcrPageResult>): OcrEngine {
  return {
    id: "fake",
    version: "fake-1",
    health: async () => ({ ok: true }),
    recognizePage,
  };
}

/** Engine that steals the lease (new token) right before the worker writes a page. */
function stealingEngine(jobId: string, stealOnPage: number): OcrEngine {
  const fake = new FakeOcrEngine();
  return baseEngine(async (input) => {
    const result = await fake.recognizePage(input);
    if (input.pageNumber === stealOnPage) {
      await db.ocrJob.update({ where: { id: jobId }, data: { leaseToken: "stolen-token" } });
    }
    return result;
  });
}

function abortAfterPage(controller: AbortController, pageNumber: number): OcrEngine {
  const fake = new FakeOcrEngine();
  return baseEngine(async (input) => {
    const result = await fake.recognizePage(input);
    if (input.pageNumber === pageNumber) controller.abort();
    return result;
  });
}

function cancelAfterPage(jobId: string, pageNumber: number): OcrEngine {
  const fake = new FakeOcrEngine();
  return baseEngine(async (input) => {
    const result = await fake.recognizePage(input);
    if (input.pageNumber === pageNumber) {
      await db.ocrJob.update({
        where: { id: jobId },
        data: { cancelRequestedAt: new Date() },
      });
    }
    return result;
  });
}

// ---------- tests ----------

// P58: these tests inspect the throwaway SQLite file directly; skipped on a PostgreSQL run (TEST_DATABASE_URL).
const suite = process.env.TEST_DATABASE_URL ? describe.skip : describe;

suite("OCR worker (P31.3)", () => {
  test("happy path: claims, writes pages, progress and terminal status", async () => {
    const { jobId } = await makeJob();

    const result = await runOnce({
      db,
      engine: new FakeOcrEngine(),
      storage,
      workerId: "worker-test",
    });
    expect(result).toMatchObject({ kind: "SUCCEEDED", jobId });

    const job = await db.ocrJob.findUniqueOrThrow({ where: { id: jobId } });
    expect(job.status).toBe("SUCCEEDED");
    expect(job.attempts).toBe(1);
    expect(job.pagesTotal).toBe(2);
    expect(job.pagesDone).toBe(2);
    expect(job.progress).toBe(100); // written together with the assembly commit
    expect(job.workerId).toBeNull();
    expect(job.leaseToken).toBeNull();
    expect(job.leaseExpiresAt).toBeNull();
    expect(job.finishedAt).toBeInstanceOf(Date);

    const pages = await db.ocrPage.findMany({
      where: { jobId },
      orderBy: { pageNumber: "asc" },
    });
    expect(pages.map((p) => p.pageNumber)).toEqual([1, 2]);
    for (const page of pages) {
      expect(page.status).toBe("DONE");
      expect(page.markdown).toBeTruthy();
      expect(JSON.parse(page.blocks!)[0].id).toBe(`p${page.pageNumber}-b01`);
      expect(JSON.parse(page.engineMeta!).id).toBe("fake");
      expect(Array.isArray(JSON.parse(page.warnings!))).toBe(true);
    }

    // P31.5: the draft was assembled in the same transaction as SUCCEEDED.
    const draft = await db.ocrDraft.findUniqueOrThrow({ where: { jobId } });
    expect(draft.revision).toBe(0);
    expect(draft.partial).toBe(false);
    expect(draft.markdown).toContain("صفحهٔ یک");
    expect(draft.markdown).toContain("صفحهٔ دو");
    const state = JSON.parse(draft.pageState!) as Record<string, { accepted: string[] }>;
    expect(Object.keys(state).sort()).toEqual(["1", "2"]);
    expect(state["1"].accepted).toEqual(["p1-b01", "p1-b02", "p1-b03"]);
  });

  test("assembly never overwrites a draft the human already edited", async () => {
    const { jobId } = await makeJob();
    await db.ocrDraft.update({
      where: { jobId },
      data: { revision: 3, markdown: "ویرایش انسانی" },
    });

    const result = await runOnce({
      db,
      engine: new FakeOcrEngine(),
      storage,
      workerId: "worker-draft-edit",
    });
    expect(result).toMatchObject({ kind: "SUCCEEDED", jobId });

    const draft = await db.ocrDraft.findUniqueOrThrow({ where: { jobId } });
    expect(draft.markdown).toBe("ویرایش انسانی");
    expect(draft.revision).toBe(3);
    expect(draft.pageState).toBeNull();
  });

  test("a terminal failure keeps the done pages as a partial draft", async () => {
    const { jobId } = await makeJob({ maxAttempts: 1 });
    const fake = new FakeOcrEngine();
    const failsOnSecondPage = baseEngine(async (input) => {
      if (input.pageNumber === 2) {
        throw new OcrEngineError("ENGINE_UNAVAILABLE", "engine down");
      }
      return fake.recognizePage(input);
    });

    const result = await runOnce({
      db,
      engine: failsOnSecondPage,
      storage,
      workerId: "worker-partial",
    });
    expect(result).toMatchObject({ kind: "FAILED", jobId });

    const draft = await db.ocrDraft.findUniqueOrThrow({ where: { jobId } });
    expect(draft.partial).toBe(true);
    expect(draft.markdown).toContain("صفحهٔ یک");
    expect(draft.markdown).not.toContain("صفحهٔ دو");
    expect(draft.warningCount).toBeGreaterThanOrEqual(1); // PARTIAL_DRAFT
    const state = JSON.parse(draft.pageState!) as Record<string, unknown>;
    expect(Object.keys(state)).toEqual(["1"]);
  });

  test("a cancelled job also assembles its partial draft", async () => {
    const { jobId } = await makeJob();

    const result = await runOnce({
      db,
      engine: cancelAfterPage(jobId, 1),
      storage,
      workerId: "worker-cancel-draft",
    });
    expect(result).toMatchObject({ kind: "CANCELLED", jobId });

    const draft = await db.ocrDraft.findUniqueOrThrow({ where: { jobId } });
    expect(draft.partial).toBe(true);
    expect(draft.markdown).toContain("صفحهٔ یک");
    expect(JSON.parse(draft.pageState!)).toHaveProperty("1");
  });

  test("claim race: two concurrent claims, exactly one wins", async () => {
    const { jobId } = await makeJob();
    const engine = new FakeOcrEngine();

    const claims = await Promise.all([
      claimNextOcrJob({ db, workerId: "worker-a", engine }),
      claimNextOcrJob({ db, workerId: "worker-b", engine }),
    ]);
    const winners = claims.filter((c) => c !== null);
    expect(winners).toHaveLength(1);

    const job = await db.ocrJob.findUniqueOrThrow({ where: { id: jobId } });
    expect(job.status).toBe("RUNNING");
    expect(job.leaseToken).toBe(winners[0]!.leaseToken);
    expect(job.attempts).toBe(1);
  });

  test("lease stolen mid-job: the old worker aborts without clobbering the new lease", async () => {
    const { jobId } = await makeJob();

    const result = await runOnce({
      db,
      engine: stealingEngine(jobId, 2),
      storage,
      workerId: "worker-old",
    });
    expect(result).toMatchObject({ kind: "LEASE_LOST", jobId });

    const job = await db.ocrJob.findUniqueOrThrow({ where: { id: jobId } });
    expect(job.status).toBe("RUNNING");
    expect(job.leaseToken).toBe("stolen-token");
    expect(job.pagesDone).toBe(1); // page 1 committed; page 2's fenced write was rejected
    expect(job.progress).toBe(50);
    const pages = await db.ocrPage.findMany({ where: { jobId } });
    expect(pages.map((p) => p.pageNumber)).toEqual([1]);
  });

  test("retry with backoff: failed page is retried, done pages are kept", async () => {
    const { jobId } = await makeJob();
    const fake = new FakeOcrEngine();
    let page1Calls = 0;
    let failedOnce = false;
    const engine = baseEngine(async (input) => {
      if (input.pageNumber === 1) page1Calls++;
      if (input.pageNumber === 2 && !failedOnce) {
        failedOnce = true;
        throw new OcrEngineError("ENGINE_UNAVAILABLE", "engine down");
      }
      return fake.recognizePage(input);
    });

    const before = Date.now();
    const first = await runOnce({ db, engine, storage, workerId: "worker-retry" });
    expect(first).toMatchObject({ kind: "RETRIED", jobId });

    let job = await db.ocrJob.findUniqueOrThrow({ where: { id: jobId } });
    expect(job.status).toBe("QUEUED");
    expect(job.attempts).toBe(1);
    expect(job.pagesTotal).toBeNull();
    expect(job.progress).toBe(0);
    expect(job.errorCode).toBe("ENGINE_UNAVAILABLE");
    expect(job.workerId).toBeNull();
    expect(job.leaseToken).toBeNull();
    const delay = job.nextAttemptAt.getTime() - before;
    expect(delay).toBeGreaterThanOrEqual(28_000);
    expect(delay).toBeLessThanOrEqual(31_000);
    expect((await db.ocrPage.findMany({ where: { jobId } })).map((p) => p.pageNumber)).toEqual([
      1,
    ]);

    // Make the retry due without waiting the 30s.
    await db.ocrJob.update({
      where: { id: jobId },
      data: { nextAttemptAt: new Date(Date.now() - 1000) },
    });
    const second = await runOnce({ db, engine, storage, workerId: "worker-retry" });
    expect(second).toMatchObject({ kind: "SUCCEEDED", jobId });

    job = await db.ocrJob.findUniqueOrThrow({ where: { id: jobId } });
    expect(job.status).toBe("SUCCEEDED");
    expect(job.pagesDone).toBe(2);
    expect(page1Calls).toBe(1); // the DONE page was skipped, not reprocessed
  });

  test("max attempts exhausted: the job ends FAILED instead of retrying forever", async () => {
    const { jobId } = await makeJob({ maxAttempts: 1 });
    const alwaysFails = baseEngine(async () => {
      throw new OcrEngineError("ENGINE_UNAVAILABLE", "engine down");
    });

    const result = await runOnce({ db, engine: alwaysFails, storage, workerId: "worker-fail" });
    expect(result).toMatchObject({ kind: "FAILED", jobId, errorCode: "ENGINE_UNAVAILABLE" });

    const job = await db.ocrJob.findUniqueOrThrow({ where: { id: jobId } });
    expect(job.status).toBe("FAILED");
    expect(job.errorCode).toBe("ENGINE_UNAVAILABLE");
    expect(job.errorMessage).toBeTruthy();
    expect(job.leaseToken).toBeNull();
    expect(job.leaseExpiresAt).toBeNull();
    expect(job.finishedAt).toBeInstanceOf(Date);
  });

  test("page timeout is enforced even when the engine ignores AbortSignal", async () => {
    const { jobId } = await makeJob();
    const stubborn = baseEngine(() => new Promise<OcrPageResult>(() => {}));

    const result = await runOnce({
      db,
      engine: stubborn,
      storage,
      workerId: "worker-timeout",
      pageTimeoutMs: 50,
    });
    expect(result).toMatchObject({ kind: "RETRIED", jobId });

    const job = await db.ocrJob.findUniqueOrThrow({ where: { id: jobId } });
    expect(job.status).toBe("QUEUED");
    expect(job.errorCode).toBe("ENGINE_TIMEOUT");
    expect(await db.ocrPage.count({ where: { jobId } })).toBe(0);
  });

  test("a result for the wrong page fails the job instead of being stored", async () => {
    const { jobId } = await makeJob();
    const fake = new FakeOcrEngine();
    const wrongPage = baseEngine(async (input) => ({
      ...(await fake.recognizePage(input)),
      pageNumber: input.pageNumber + 1,
    }));

    const result = await runOnce({
      db,
      engine: wrongPage,
      storage,
      workerId: "worker-mismatch",
    });
    expect(result).toMatchObject({ kind: "FAILED", jobId, errorCode: "ENGINE_UNAVAILABLE" });
    expect(await db.ocrPage.count({ where: { jobId } })).toBe(0);
  });

  test("oversized engine markdown fails the job instead of filling the DB", async () => {
    const { jobId } = await makeJob();
    const tooBig = baseEngine(async (input) => ({
      ...(await new FakeOcrEngine().recognizePage(input)),
      markdown: "x".repeat(OCR_MAX_MARKDOWN_BYTES + 1),
    }));

    const result = await runOnce({ db, engine: tooBig, storage, workerId: "worker-big" });
    expect(result).toMatchObject({ kind: "FAILED", jobId, errorCode: "ENGINE_UNAVAILABLE" });
    expect(await db.ocrPage.count({ where: { jobId } })).toBe(0);
  });

  test("sweeper requeues an expired lease only while token and lease are unchanged", async () => {
    const { jobId } = await makeJob();
    await db.ocrJob.update({
      where: { id: jobId },
      data: {
        status: "RUNNING",
        workerId: "dead-worker",
        leaseToken: "lease-a",
        leaseExpiresAt: new Date(Date.now() - 60_000),
      },
    });

    const now = new Date();
    const observed = (await findExpiredLeases(db, now)).find((j) => j.id === jobId)!;
    expect(observed.leaseToken).toBe("lease-a");

    // A new worker claimed the job after the sweeper read it.
    await db.ocrJob.update({
      where: { id: jobId },
      data: { leaseToken: "lease-b", leaseExpiresAt: new Date(Date.now() + 60_000) },
    });
    expect(await requeueExpiredLease(db, observed, now)).toBe("SKIPPED");
    expect((await db.ocrJob.findUniqueOrThrow({ where: { id: jobId } })).status).toBe("RUNNING");

    // The current lease expires too → requeued, then claimable again.
    await db.ocrJob.update({
      where: { id: jobId },
      data: { leaseExpiresAt: new Date(Date.now() - 60_000) },
    });
    const swept = await sweepExpiredLeases({ db });
    expect(swept.requeued).toBe(1);
    let job = await db.ocrJob.findUniqueOrThrow({ where: { id: jobId } });
    expect(job.status).toBe("QUEUED");
    expect(job.leaseToken).toBeNull();
    expect(job.leaseExpiresAt).toBeNull();
    expect(job.errorCode).toBe("WORKER_LOST");

    await db.ocrJob.update({
      where: { id: jobId },
      data: { nextAttemptAt: new Date(Date.now() - 1000) },
    });
    const result = await runOnce({
      db,
      engine: new FakeOcrEngine(),
      storage,
      workerId: "worker-sweep",
    });
    expect(result).toMatchObject({ kind: "SUCCEEDED", jobId });
  });

  test("graceful shutdown: releases the lease and keeps the pages already written", async () => {
    const { jobId } = await makeJob();
    const controller = new AbortController();

    const result = await runOnce({
      db,
      engine: abortAfterPage(controller, 1),
      storage,
      workerId: "worker-shutdown",
      signal: controller.signal,
    });
    expect(result).toMatchObject({ kind: "RELEASED", jobId });

    const job = await db.ocrJob.findUniqueOrThrow({ where: { id: jobId } });
    expect(job.status).toBe("QUEUED");
    expect(job.workerId).toBeNull();
    expect(job.leaseToken).toBeNull();
    expect(job.leaseExpiresAt).toBeNull();
    expect(job.pagesDone).toBe(1);
    expect((await db.ocrPage.findMany({ where: { jobId } })).map((p) => p.pageNumber)).toEqual([
      1,
    ]);
  });

  test("cancel requested mid-job: stops at the page boundary and marks CANCELLED", async () => {
    const { jobId } = await makeJob();

    const result = await runOnce({
      db,
      engine: cancelAfterPage(jobId, 1),
      storage,
      workerId: "worker-cancel",
    });
    expect(result).toMatchObject({ kind: "CANCELLED", jobId });

    const job = await db.ocrJob.findUniqueOrThrow({ where: { id: jobId } });
    expect(job.status).toBe("CANCELLED");
    expect(job.cancelRequestedAt).not.toBeNull();
    expect(job.finishedAt).toBeInstanceOf(Date);
    expect((await db.ocrPage.findMany({ where: { jobId } })).map((p) => p.pageNumber)).toEqual([
      1,
    ]);
  });

  test("empty source: pagesTotal 0 is INVALID_SOURCE, never a division by zero", async () => {
    const { jobId } = await makeJob({ body: Buffer.from("   ") });

    const result = await runOnce({
      db,
      engine: new FakeOcrEngine(),
      storage,
      workerId: "worker-empty",
    });
    expect(result).toMatchObject({ kind: "FAILED", jobId, errorCode: "INVALID_SOURCE" });

    const job = await db.ocrJob.findUniqueOrThrow({ where: { id: jobId } });
    expect(job.status).toBe("FAILED");
    expect(job.pagesTotal).toBe(0);
  });

  test("the fake engine fails closed in production", () => {
    // @types/node declares NODE_ENV readonly; the test mutates it deliberately.
    const env = process.env as Record<string, string | undefined>;
    const previous = env.NODE_ENV;
    env.NODE_ENV = "production";
    try {
      expect(() => new FakeOcrEngine()).toThrow(/production/);
    } finally {
      if (previous === undefined) delete env.NODE_ENV;
      else env.NODE_ENV = previous;
    }
  });
});

// ---------- P38: image source normalization ----------

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function crc32(buf: Buffer): number {
  let c = ~0;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

/**
 * A 1×1 PNG whose IHDR claims 8000×8000 (> OCR_MAX_SOURCE_PIXELS): sharp
 * rejects it on the pixel cap before decoding, so no huge fixture is needed.
 */
async function oversizedPng(): Promise<Buffer> {
  const png = Buffer.from(
    await sharp({ create: { width: 1, height: 1, channels: 3, background: { r: 1, g: 2, b: 3 } } })
      .png()
      .toBuffer()
  );
  png.writeUInt32BE(8000, 16); // IHDR width
  png.writeUInt32BE(8000, 20); // IHDR height
  png.writeUInt32BE(crc32(png.subarray(12, 29)), 29); // CRC over type + data
  return png;
}

suite("image source normalization (P38)", () => {
  test("normalizes a JPEG upload to the engine's PNG contract with real dimensions", async () => {
    const jpeg = fs.readFileSync(path.join(process.cwd(), "tests", "fixtures", "ocr", "exif-rotated.jpg"));
    const { jobId } = await makeJob({ body: jpeg, contentType: "image/jpeg" });

    let captured: OcrPageInput | null = null;
    const fake = new FakeOcrEngine();
    const engine = baseEngine(async (input) => {
      captured = input;
      return fake.recognizePage(input);
    });

    const result = await runOnce({ db, engine, storage, workerId: "worker-image" });
    expect(result).toMatchObject({ kind: "SUCCEEDED", jobId });

    const input = captured!;
    expect(input.mimeType).toBe("image/png");
    expect(input.image.subarray(0, 8)).toEqual(PNG_MAGIC);
    // EXIF orientation 6 (20×10 → 10×20), then scaled into the 2400 box.
    expect(input.width).toBe(1200);
    expect(input.height).toBe(2400);
    expect(input.dpi).toBe(0);

    const page = await db.ocrPage.findFirstOrThrow({ where: { jobId } });
    expect(page.width).toBe(1200);
    expect(page.height).toBe(2400);
    expect(page.dpi).toBe(0);
  });

  test("an image over the pixel cap fails the job as INVALID_SOURCE", async () => {
    const { jobId } = await makeJob({ body: await oversizedPng(), contentType: "image/png" });

    const result = await runOnce({
      db,
      engine: new FakeOcrEngine(),
      storage,
      workerId: "worker-image-bomb",
    });
    expect(result).toMatchObject({ kind: "FAILED", jobId, errorCode: "INVALID_SOURCE" });
    expect(await db.ocrPage.count({ where: { jobId } })).toBe(0);
  });
});

