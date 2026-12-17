// Integration tests — P31.2 OCR job API (create/list/get/cancel/retry/delete/source).
// No OCR upload/worker API exists yet, so source rows are created through the
// run's throwaway SQLite DB with Prisma directly (the same DB the ephemeral
// server uses, created by tests/global-setup.ts) and files are written with the
// storage helpers rooted at the server's UPLOADS_DIR. The DB path is asserted
// to be /tmp/oeg-test-*.db before any write — the dev DB is never touched.
import { describe, test, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import { PrismaClient } from "@prisma/client";
import { api, createPamphlet, loginAs, registerUser, DEMO_USERS } from "../helpers/server";

const baseUrl = () => fs.readFileSync("/tmp/oeg-test-url.txt", "utf8").trim();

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

/** tests/helpers/server.ts keeps UPLOADS_DIR private, so read it from the
 * ephemeral server's process environment (matched by its DATABASE_URL). */
function serverUploadsDir(dbPath: string): string {
  for (const pid of fs.readdirSync("/proc")) {
    if (!/^\d+$/.test(pid)) continue;
    let raw: string;
    try {
      raw = fs.readFileSync(`/proc/${pid}/environ`, "utf8");
    } catch {
      continue; // process exited or is not ours
    }
    const env: Record<string, string> = {};
    for (const entry of raw.split("\0")) {
      const i = entry.indexOf("=");
      if (i > 0) env[entry.slice(0, i)] = entry.slice(i + 1);
    }
    if (env.DATABASE_URL === `file:${dbPath}` && env.UPLOADS_DIR) return env.UPLOADS_DIR;
  }
  throw new Error(`could not find the ephemeral server process for ${dbPath}`);
}

type StorageModule = typeof import("../../src/lib/server/storage");

let db: PrismaClient;
let storage: StorageModule;
const createdUserIds: string[] = [];
const createdPamphletIds: string[] = [];

beforeAll(async () => {
  const dbPath = throwawayDbPath();
  expect(dbPath).toMatch(/^\/tmp\/oeg-test-\d+\.db$/);
  db = new PrismaClient({ datasourceUrl: `file:${dbPath}` });

  // storage.ts reads UPLOADS_DIR once at import time (§11.2): set it first.
  const uploadsDir = serverUploadsDir(dbPath);
  expect(uploadsDir).toMatch(/^\/tmp\/oeg-test-uploads-\d+$/);
  process.env.UPLOADS_DIR = uploadsDir;
  storage = await import("../../src/lib/server/storage");
});

afterAll(async () => {
  if (!db) return;
  // FK order: jobs/uploads hang off pamphlets + users; the DB is discarded by
  // the test teardown, this only keeps the shared run clean for later files.
  await db.ocrJob.deleteMany({ where: { requestedById: { in: createdUserIds } } });
  await db.ocrUpload.deleteMany({ where: { userId: { in: createdUserIds } } });
  await db.pamphlet.deleteMany({ where: { id: { in: createdPamphletIds } } });
  await db.user.deleteMany({ where: { id: { in: createdUserIds } } });
  await db.rateLimitAttempt.deleteMany({
    where: { key: { in: createdUserIds.map((id) => `ocr-job:${id}`) } },
  });
  await db.$disconnect();
});

// ---------- fixtures ----------

async function newUser() {
  const u = await registerUser(baseUrl());
  createdUserIds.push(u.user.id);
  return u;
}

async function newPamphlet(cookie: string): Promise<string> {
  const id = await createPamphlet(baseUrl(), cookie);
  createdPamphletIds.push(id);
  return id;
}

const PDF_BODY = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n");

async function newAttachment(opts: {
  pamphletId: string;
  authorId: string;
  contentType?: string;
  body?: Buffer;
}) {
  const version = await db.pamphletVersion.findFirstOrThrow({
    where: { pamphletId: opts.pamphletId },
    orderBy: { versionNumber: "desc" },
    select: { id: true },
  });
  const contentType = opts.contentType ?? "application/pdf";
  const body = opts.body ?? PDF_BODY;
  const storageKey = await storage.saveFile(body, contentType === "application/pdf" ? "pdf" : "bin");
  return db.pamphletAttachment.create({
    data: {
      pamphletId: opts.pamphletId,
      versionId: version.id,
      fileName: "sample.pdf",
      storageKey,
      contentType,
      sizeBytes: body.length,
      uploadedById: opts.authorId,
    },
    select: { id: true, versionId: true, storageKey: true },
  });
}

const PNG_BODY = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

async function newUpload(userId: string, body: Buffer = PNG_BODY) {
  const storageKey = await storage.saveFile(body, "png", "ocr-inputs");
  return db.ocrUpload.create({
    data: {
      userId,
      storageKey,
      fileName: "page.png",
      contentType: "image/png",
      sizeBytes: body.length,
    },
    select: { id: true, storageKey: true },
  });
}

/** A job (and usually its draft) in an arbitrary state, for guard tests. */
async function newJob(opts: {
  userId: string;
  pamphletId: string;
  attachmentId?: string;
  storageKey?: string;
  status?: string;
  draft?: { status?: string; revision?: number } | null;
}) {
  const job = await db.ocrJob.create({
    data: {
      sourceType: opts.storageKey ? "UPLOAD" : "ATTACHMENT",
      attachmentId: opts.attachmentId,
      storageKey: opts.storageKey,
      pamphletId: opts.pamphletId,
      requestedById: opts.userId,
      status: opts.status ?? "QUEUED",
    },
    select: { id: true },
  });
  let draftId: string | null = null;
  if (opts.draft !== null) {
    const draft = await db.ocrDraft.create({
      data: {
        jobId: job.id,
        pamphletId: opts.pamphletId,
        status: opts.draft?.status ?? "DRAFT",
        revision: opts.draft?.revision ?? 0,
      },
      select: { id: true },
    });
    draftId = draft.id;
  }
  return { jobId: job.id, draftId };
}

interface JobCreated {
  id: string;
  status: string;
  progress: number;
  pagesTotal: number | null;
  draftId: string;
  createdAt: string;
  error?: string;
  code?: string;
  activeJobId?: string;
}

function createJob(cookie: string, body: Record<string, unknown>) {
  return api<JobCreated>(baseUrl(), "/api/v1/ocr/jobs", {
    method: "POST",
    cookie,
    json: body,
  });
}

// ---------- 401 ----------

// P58: these tests inspect the throwaway SQLite file directly; skipped on a PostgreSQL run (TEST_DATABASE_URL).
const suite = process.env.TEST_DATABASE_URL ? describe.skip : describe;

suite("OCR jobs — authentication", () => {
  test("every job route is 401 for anonymous callers", async () => {
    const id = "missing";
    const cases: Array<[string, string, unknown]> = [
      ["POST", "/api/v1/ocr/jobs", {}],
      ["GET", "/api/v1/ocr/jobs", undefined],
      ["GET", `/api/v1/ocr/jobs/${id}`, undefined],
      ["DELETE", `/api/v1/ocr/jobs/${id}`, undefined],
      ["POST", `/api/v1/ocr/jobs/${id}/cancel`, undefined],
      ["POST", `/api/v1/ocr/jobs/${id}/retry`, undefined],
      ["GET", `/api/v1/ocr/jobs/${id}/source`, undefined],
    ];
    for (const [method, path, json] of cases) {
      const r = await api(baseUrl(), path, { method, json });
      expect(r.status, `${method} ${path}`).toBe(401);
    }
  });
});

// ---------- create ----------

suite("OCR jobs — POST /ocr/jobs (attachment)", () => {
  test("author → 201 QUEUED; draft snapshots base version and source version", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const attachment = await newAttachment({ pamphletId, authorId: author.user.id });

    const r = await createJob(author.cookie, { attachmentId: attachment.id });
    expect(r.status).toBe(201);
    expect(r.data.status).toBe("QUEUED");
    expect(r.data.progress).toBe(0);
    expect(r.data.pagesTotal).toBeNull();
    expect(r.data.draftId).toBeTruthy();
    expect(r.data.createdAt).toBeTruthy();

    const job = await db.ocrJob.findUniqueOrThrow({
      where: { id: r.data.id },
      include: { draft: true },
    });
    expect(job.sourceType).toBe("ATTACHMENT");
    expect(job.attachmentId).toBe(attachment.id);
    expect(job.pamphletId).toBe(pamphletId);
    expect(job.requestedById).toBe(author.user.id);
    expect(job.draft?.id).toBe(r.data.draftId);
    expect(job.draft?.baseVersionNumber).toBe(1);
    expect(job.draft?.sourceVersionId).toBe(attachment.versionId);
  });

  test("input validation: 400 without attachmentId or with a bad sourceType", async () => {
    const author = await newUser();
    const empty = await createJob(author.cookie, {});
    expect(empty.status).toBe(400);
    const badType = await createJob(author.cookie, { sourceType: "NOPE", attachmentId: "x" });
    expect(badType.status).toBe(400);
    const noUpload = await createJob(author.cookie, { sourceType: "UPLOAD" });
    expect(noUpload.status).toBe(400);
  });

  test("unknown attachment → 404; someone else's attachment → 403", async () => {
    const author = await newUser();
    const other = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const attachment = await newAttachment({ pamphletId, authorId: author.user.id });

    const missing = await createJob(author.cookie, { attachmentId: "missing" });
    expect(missing.status).toBe(404);

    const forbidden = await createJob(other.cookie, { attachmentId: attachment.id });
    expect(forbidden.status).toBe(403);
    expect(forbidden.data.error).toBe("فقط نویسندهٔ جزوه می‌تواند تبدیل را شروع کند");
  });

  test("unsupported attachment type → 415", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const attachment = await newAttachment({
      pamphletId,
      authorId: author.user.id,
      contentType: "application/zip",
    });
    const r = await createJob(author.cookie, { attachmentId: attachment.id });
    expect(r.status).toBe(415);
  });

  test("active-job conflict: same attachment and same user → 409 JOB_ACTIVE", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const first = await createJob(author.cookie, {
      attachmentId: (await newAttachment({ pamphletId, authorId: author.user.id })).id,
    });
    expect(first.status).toBe(201);

    const secondAttachment = await newAttachment({ pamphletId, authorId: author.user.id });
    const sameUser = await createJob(author.cookie, { attachmentId: secondAttachment.id });
    expect(sameUser.status).toBe(409);
    expect(sameUser.data.code).toBe("JOB_ACTIVE");
    expect(sameUser.data.activeJobId).toBe(first.data.id);
  });
});

suite("OCR jobs — POST /ocr/jobs (upload)", () => {
  test("owned upload → 201, key copied and upload consumed", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const upload = await newUpload(author.user.id);

    const r = await createJob(author.cookie, {
      sourceType: "UPLOAD",
      uploadId: upload.id,
      pamphletId,
    });
    expect(r.status).toBe(201);

    const job = await db.ocrJob.findUniqueOrThrow({ where: { id: r.data.id } });
    expect(job.sourceType).toBe("UPLOAD");
    expect(job.attachmentId).toBeNull();
    expect(job.storageKey).toBe(upload.storageKey);
    const row = await db.ocrUpload.findUniqueOrThrow({ where: { id: upload.id } });
    expect(row.consumedByJobId).toBe(r.data.id);

    // One image per job: a consumed upload cannot start another job.
    const again = await createJob(author.cookie, {
      sourceType: "UPLOAD",
      uploadId: upload.id,
      pamphletId,
    });
    expect(again.status).toBe(409);
    expect(again.data.code).toBe("UPLOAD_CONSUMED");
  });

  test("someone else's upload → 403; a non-authored pamphlet → 403", async () => {
    const author = await newUser();
    const other = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const foreignUpload = await newUpload(other.user.id);

    const notMine = await createJob(other.cookie, {
      sourceType: "UPLOAD",
      uploadId: foreignUpload.id,
      pamphletId,
    });
    expect(notMine.status).toBe(403);

    const ownUpload = await newUpload(author.user.id);
    const notAuthor = await createJob(other.cookie, {
      sourceType: "UPLOAD",
      uploadId: ownUpload.id,
      pamphletId,
    });
    expect(notAuthor.status).toBe(403);
  });
});

suite("OCR jobs — create rate limit", () => {
  test("11th create in the hour → 429 with Retry-After", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const attachment = await newAttachment({ pamphletId, authorId: author.user.id });

    // Cancel each job so the active-job guard (not the limiter) is not the
    // reason for the later 201s; the 11th request is over the 10/h budget.
    for (let i = 0; i < 10; i++) {
      const r = await createJob(author.cookie, { attachmentId: attachment.id });
      expect(r.status, `create #${i + 1}`).toBe(201);
      const cancel = await api(baseUrl(), `/api/v1/ocr/jobs/${r.data.id}/cancel`, {
        method: "POST",
        cookie: author.cookie,
      });
      expect(cancel.status).toBe(200);
    }

    const blocked = await createJob(author.cookie, { attachmentId: attachment.id });
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBe("3600");
  });
});

// ---------- read ----------

suite("OCR jobs — GET /ocr/jobs/[id]", () => {
  test("author 200 (poll shape); another user 404; admin 200 but read-only", async () => {
    const author = await newUser();
    const other = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const attachment = await newAttachment({ pamphletId, authorId: author.user.id });
    const created = await createJob(author.cookie, { attachmentId: attachment.id });
    expect(created.status).toBe(201);

    const mine = await api<Record<string, unknown>>(
      baseUrl(),
      `/api/v1/ocr/jobs/${created.data.id}`,
      { cookie: author.cookie }
    );
    expect(mine.status).toBe(200);
    expect(mine.data.id).toBe(created.data.id);
    expect(mine.data.status).toBe("QUEUED");
    expect(mine.data.draftId).toBe(created.data.draftId);
    expect(mine.data.engine).toEqual({ id: "auto", version: null });
    expect(mine.data.error).toBeNull();
    expect(mine.data.cancelRequested).toBe(false);

    const hidden = await api(baseUrl(), `/api/v1/ocr/jobs/${created.data.id}`, {
      cookie: other.cookie,
    });
    expect(hidden.status).toBe(404);

    const adminCookie = await loginAs(baseUrl(), DEMO_USERS.founder.email);
    const asAdmin = await api<Record<string, unknown>>(
      baseUrl(),
      `/api/v1/ocr/jobs/${created.data.id}`,
      { cookie: adminCookie }
    );
    expect(asAdmin.status).toBe(200);

    // Admin GETs never extend to mutations.
    const cancel = await api(baseUrl(), `/api/v1/ocr/jobs/${created.data.id}/cancel`, {
      method: "POST",
      cookie: adminCookie,
    });
    expect(cancel.status).toBe(403);
    const del = await api(baseUrl(), `/api/v1/ocr/jobs/${created.data.id}`, {
      method: "DELETE",
      cookie: adminCookie,
    });
    expect(del.status).toBe(403);
  });

  test("unknown id → 404", async () => {
    const author = await newUser();
    const r = await api(baseUrl(), "/api/v1/ocr/jobs/missing", { cookie: author.cookie });
    expect(r.status).toBe(404);
  });
});

suite("OCR jobs — GET /ocr/jobs (list)", () => {
  test("own jobs only; pamphlet/status filters; admin sees others", async () => {
    const author = await newUser();
    const other = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const attachment = await newAttachment({ pamphletId, authorId: author.user.id });
    const job = await createJob(author.cookie, { attachmentId: attachment.id });
    expect(job.status).toBe(201);

    const mine = await api<{ items: Array<{ id: string; pamphletId: string }>; total: number }>(
      baseUrl(),
      `/api/v1/ocr/jobs?pamphletId=${pamphletId}`,
      { cookie: author.cookie }
    );
    expect(mine.status).toBe(200);
    expect(mine.data.items.map((i) => i.id)).toContain(job.data.id);
    expect(mine.data.items[0].pamphletId).toBe(pamphletId);

    const notMine = await api<{ items: unknown[] }>(
      baseUrl(),
      `/api/v1/ocr/jobs?pamphletId=${pamphletId}`,
      { cookie: other.cookie }
    );
    expect(notMine.data.items).toHaveLength(0);

    const adminCookie = await loginAs(baseUrl(), DEMO_USERS.founder.email);
    const asAdmin = await api<{ items: Array<{ id: string }> }>(
      baseUrl(),
      `/api/v1/ocr/jobs?pamphletId=${pamphletId}`,
      { cookie: adminCookie }
    );
    expect(asAdmin.data.items.map((i) => i.id)).toContain(job.data.id);

    const queued = await api<{ items: Array<{ id: string; status: string }> }>(
      baseUrl(),
      `/api/v1/ocr/jobs?pamphletId=${pamphletId}&status=QUEUED`,
      { cookie: author.cookie }
    );
    expect(queued.data.items.map((i) => i.id)).toContain(job.data.id);
    const succeeded = await api<{ items: unknown[] }>(
      baseUrl(),
      `/api/v1/ocr/jobs?pamphletId=${pamphletId}&status=SUCCEEDED`,
      { cookie: author.cookie }
    );
    expect(succeeded.data.items).toHaveLength(0);

    const badStatus = await api(baseUrl(), "/api/v1/ocr/jobs?status=NOPE", {
      cookie: author.cookie,
    });
    expect(badStatus.status).toBe(400);
  });
});

// ---------- cancel ----------

suite("OCR jobs — POST /ocr/jobs/[id]/cancel", () => {
  test("QUEUED → 200 CANCELLED; a terminal job → 409", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const { jobId } = await newJob({ userId: author.user.id, pamphletId });

    const r = await api<{ status: string }>(baseUrl(), `/api/v1/ocr/jobs/${jobId}/cancel`, {
      method: "POST",
      cookie: author.cookie,
    });
    expect(r.status).toBe(200);
    expect(r.data.status).toBe("CANCELLED");
    const row = await db.ocrJob.findUniqueOrThrow({ where: { id: jobId } });
    expect(row.status).toBe("CANCELLED");
    expect(row.finishedAt).not.toBeNull();

    const again = await api<{ code: string }>(baseUrl(), `/api/v1/ocr/jobs/${jobId}/cancel`, {
      method: "POST",
      cookie: author.cookie,
    });
    expect(again.status).toBe(409);
    expect(again.data.code).toBe("JOB_TERMINAL");
  });

  test("RUNNING → 202 with cancelRequested and the flag persisted", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const { jobId } = await newJob({ userId: author.user.id, pamphletId, status: "RUNNING" });

    const r = await api<{ status: string; cancelRequested: boolean }>(
      baseUrl(),
      `/api/v1/ocr/jobs/${jobId}/cancel`,
      { method: "POST", cookie: author.cookie }
    );
    expect(r.status).toBe(202);
    expect(r.data).toEqual({ status: "RUNNING", cancelRequested: true });
    const row = await db.ocrJob.findUniqueOrThrow({ where: { id: jobId } });
    expect(row.cancelRequestedAt).not.toBeNull();
  });

  test("another user → 403; unknown id → 404", async () => {
    const author = await newUser();
    const other = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const { jobId } = await newJob({ userId: author.user.id, pamphletId });

    const forbidden = await api(baseUrl(), `/api/v1/ocr/jobs/${jobId}/cancel`, {
      method: "POST",
      cookie: other.cookie,
    });
    expect(forbidden.status).toBe(403);
    const missing = await api(baseUrl(), "/api/v1/ocr/jobs/missing/cancel", {
      method: "POST",
      cookie: author.cookie,
    });
    expect(missing.status).toBe(404);
  });
});

// ---------- retry ----------

suite("OCR jobs — POST /ocr/jobs/[id]/retry", () => {
  test("FAILED with an untouched draft → 200 QUEUED, lease fields cleared, errorCode kept", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const job = await db.ocrJob.create({
      data: {
        pamphletId,
        requestedById: author.user.id,
        status: "FAILED",
        attempts: 2,
        workerId: "worker-1",
        leaseToken: "lease-1",
        leaseExpiresAt: new Date(),
        cancelRequestedAt: new Date(),
        errorCode: "ENGINE_TIMEOUT",
        errorMessage: "engine timed out",
        finishedAt: new Date(),
      },
      select: { id: true },
    });
    await db.ocrDraft.create({ data: { jobId: job.id, pamphletId } });

    const r = await api<{ status: string }>(baseUrl(), `/api/v1/ocr/jobs/${job.id}/retry`, {
      method: "POST",
      cookie: author.cookie,
    });
    expect(r.status).toBe(200);
    expect(r.data.status).toBe("QUEUED");

    const row = await db.ocrJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(row.status).toBe("QUEUED");
    expect(row.attempts).toBe(0);
    expect(row.workerId).toBeNull();
    expect(row.leaseToken).toBeNull();
    expect(row.leaseExpiresAt).toBeNull();
    expect(row.cancelRequestedAt).toBeNull();
    expect(row.errorCode).toBe("ENGINE_TIMEOUT");
  });

  test("CANCELLED with an untouched draft → 200; QUEUED → 409 JOB_NOT_RETRYABLE", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const cancelled = await newJob({ userId: author.user.id, pamphletId, status: "CANCELLED" });
    const ok = await api(baseUrl(), `/api/v1/ocr/jobs/${cancelled.jobId}/retry`, {
      method: "POST",
      cookie: author.cookie,
    });
    expect(ok.status).toBe(200);

    const queued = await newJob({ userId: author.user.id, pamphletId });
    const r = await api<{ code: string }>(baseUrl(), `/api/v1/ocr/jobs/${queued.jobId}/retry`, {
      method: "POST",
      cookie: author.cookie,
    });
    expect(r.status).toBe(409);
    expect(r.data.code).toBe("JOB_NOT_RETRYABLE");
  });

  test("edited draft → 409 DRAFT_EDITED; applied draft → 409 DRAFT_APPLIED", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const edited = await newJob({
      userId: author.user.id,
      pamphletId,
      status: "FAILED",
      draft: { revision: 3 },
    });
    const r1 = await api<{ code: string }>(baseUrl(), `/api/v1/ocr/jobs/${edited.jobId}/retry`, {
      method: "POST",
      cookie: author.cookie,
    });
    expect(r1.status).toBe(409);
    expect(r1.data.code).toBe("DRAFT_EDITED");

    const applied = await newJob({
      userId: author.user.id,
      pamphletId,
      status: "FAILED",
      draft: { status: "APPLIED" },
    });
    const r2 = await api<{ code: string }>(baseUrl(), `/api/v1/ocr/jobs/${applied.jobId}/retry`, {
      method: "POST",
      cookie: author.cookie,
    });
    expect(r2.status).toBe(409);
    expect(r2.data.code).toBe("DRAFT_APPLIED");
    // The applied draft's job was not requeued.
    const row = await db.ocrJob.findUniqueOrThrow({ where: { id: applied.jobId } });
    expect(row.status).toBe("FAILED");
  });

  test("another user → 403; unknown id → 404", async () => {
    const author = await newUser();
    const other = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const { jobId } = await newJob({ userId: author.user.id, pamphletId, status: "FAILED" });

    const forbidden = await api(baseUrl(), `/api/v1/ocr/jobs/${jobId}/retry`, {
      method: "POST",
      cookie: other.cookie,
    });
    expect(forbidden.status).toBe(403);
    const missing = await api(baseUrl(), "/api/v1/ocr/jobs/missing/retry", {
      method: "POST",
      cookie: author.cookie,
    });
    expect(missing.status).toBe(404);
  });
});

// ---------- delete ----------

suite("OCR jobs — DELETE /ocr/jobs/[id]", () => {
  test("active → 409; applied draft → 409", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);

    const active = await newJob({ userId: author.user.id, pamphletId });
    const r1 = await api<{ code: string }>(baseUrl(), `/api/v1/ocr/jobs/${active.jobId}`, {
      method: "DELETE",
      cookie: author.cookie,
    });
    expect(r1.status).toBe(409);
    expect(r1.data.code).toBe("JOB_ACTIVE");

    const applied = await newJob({
      userId: author.user.id,
      pamphletId,
      status: "SUCCEEDED",
      draft: { status: "APPLIED" },
    });
    const r2 = await api<{ code: string }>(baseUrl(), `/api/v1/ocr/jobs/${applied.jobId}`, {
      method: "DELETE",
      cookie: author.cookie,
    });
    expect(r2.status).toBe(409);
    expect(r2.data.code).toBe("DRAFT_APPLIED");
    expect(await db.ocrJob.findUnique({ where: { id: applied.jobId } })).not.toBeNull();
  });

  test("terminal job → 200 and its draft is cascaded", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const { jobId, draftId } = await newJob({
      userId: author.user.id,
      pamphletId,
      status: "CANCELLED",
    });
    const r = await api<{ deleted: boolean }>(baseUrl(), `/api/v1/ocr/jobs/${jobId}`, {
      method: "DELETE",
      cookie: author.cookie,
    });
    expect(r.status).toBe(200);
    expect(r.data).toEqual({ deleted: true });
    expect(await db.ocrJob.findUnique({ where: { id: jobId } })).toBeNull();
    expect(await db.ocrDraft.findUnique({ where: { id: draftId! } })).toBeNull();
  });

  test("another user → 403; unknown id → 404", async () => {
    const author = await newUser();
    const other = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const { jobId } = await newJob({ userId: author.user.id, pamphletId, status: "CANCELLED" });

    const forbidden = await api(baseUrl(), `/api/v1/ocr/jobs/${jobId}`, {
      method: "DELETE",
      cookie: other.cookie,
    });
    expect(forbidden.status).toBe(403);
    const missing = await api(baseUrl(), "/api/v1/ocr/jobs/missing", {
      method: "DELETE",
      cookie: author.cookie,
    });
    expect(missing.status).toBe(404);
  });
});

// ---------- source ----------

suite("OCR jobs — GET /ocr/jobs/[id]/source", () => {
  test("attachment source: author 200 inline no-store; another user 404; admin 200", async () => {
    const author = await newUser();
    const other = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const attachment = await newAttachment({ pamphletId, authorId: author.user.id });
    const created = await createJob(author.cookie, { attachmentId: attachment.id });
    expect(created.status).toBe(201);
    const url = `${baseUrl()}/api/v1/ocr/jobs/${created.data.id}/source`;

    const res = await fetch(url, { headers: { Cookie: author.cookie } });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(Buffer.from(await res.arrayBuffer()).equals(PDF_BODY)).toBe(true);

    const hidden = await fetch(url, { headers: { Cookie: other.cookie } });
    expect(hidden.status).toBe(404);

    const adminCookie = await loginAs(baseUrl(), DEMO_USERS.founder.email);
    const asAdmin = await fetch(url, { headers: { Cookie: adminCookie } });
    expect(asAdmin.status).toBe(200);
  });

  test("upload source streams the stored image with the upload's content type", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const upload = await newUpload(author.user.id);
    const created = await createJob(author.cookie, {
      sourceType: "UPLOAD",
      uploadId: upload.id,
      pamphletId,
    });
    expect(created.status).toBe(201);

    const res = await fetch(`${baseUrl()}/api/v1/ocr/jobs/${created.data.id}/source`, {
      headers: { Cookie: author.cookie },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(Buffer.from(await res.arrayBuffer()).equals(PNG_BODY)).toBe(true);
  });
});
