// Integration tests — P31.7 direct image upload for OCR (POST /ocr/uploads).
// Multipart validation (magic bytes, size, empty), pamphlet-author authorization,
// uploader ownership in OcrUpload, the 20/h rate limit and the no-orphan-file
// guarantee. The ephemeral server's DB/uploads dir are located the same way as
// in ocr-jobs-api.test.ts and asserted to be throwaway paths before any write.
import { describe, test, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { OCR_MAX_IMAGE_BYTES } from "../../src/lib/ocr/constants";
import { api, createPamphlet, registerUser } from "../helpers/server";

const baseUrl = () => fs.readFileSync("/tmp/oeg-test-url.txt", "utf8").trim();

/** Newest throwaway DB of this run (stale DBs from crashed runs may coexist). */
function throwawayDbPath(): string {
  const dbs = fs
    .readdirSync("/tmp")
    .filter((f) => /^oeg-test-\d+\.db$/.test(f))
    .map((f) => ({ path: `/tmp/${f}`, mtime: fs.statSync(`/tmp/${f}`).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
  if (dbs.length === 0) throw new Error("no /tmp/oeg-test-*.db found — global setup did not run");
  return dbs[0].path;
}

/** The ephemeral server keeps UPLOADS_DIR private; read it from its process env. */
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

let db: PrismaClient;
let uploadsDir: string;
const createdUserIds: string[] = [];
const createdPamphletIds: string[] = [];

beforeAll(async () => {
  const dbPath = throwawayDbPath();
  expect(dbPath).toMatch(/^\/tmp\/oeg-test-\d+\.db$/);
  db = new PrismaClient({ datasourceUrl: `file:${dbPath}` });
  uploadsDir = serverUploadsDir(dbPath);
  expect(uploadsDir).toMatch(/^\/tmp\/oeg-test-uploads-\d+$/);
});

afterAll(async () => {
  if (!db) return;
  await db.ocrJob.deleteMany({ where: { requestedById: { in: createdUserIds } } });
  await db.ocrUpload.deleteMany({ where: { userId: { in: createdUserIds } } });
  await db.pamphlet.deleteMany({ where: { id: { in: createdPamphletIds } } });
  await db.user.deleteMany({ where: { id: { in: createdUserIds } } });
  await db.rateLimitAttempt.deleteMany({
    where: { key: { in: createdUserIds.map((id) => `ocr-upload:${id}`) } },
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

/** 1×1 transparent PNG — a real PNG so file-type sniffs image/png. */
const PNG_BODY = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

const PDF_BODY = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n");

function pngFile(body: Buffer = PNG_BODY, name = "page.png", type = "image/png"): File {
  // Re-wrap the Buffer: its ArrayBufferLike backing is not assignable to a File part.
  return new File([new Uint8Array(body)], name, { type });
}

interface UploadCreated {
  uploadId: string;
  fileName: string;
  sizeBytes: number;
  error?: string;
}

function upload(
  pamphletId: string | null,
  cookie: string,
  file: File
): Promise<{ status: number; data: UploadCreated; headers: Headers }> {
  const fd = new FormData();
  fd.append("file", file);
  if (pamphletId) fd.append("pamphletId", pamphletId);
  return api<UploadCreated>(baseUrl(), "/api/v1/ocr/uploads", {
    method: "POST",
    cookie,
    body: fd,
  });
}

/** Files currently stored under the OCR inputs subdir (validation-failure checks). */
function ocrInputFiles(): string[] {
  try {
    return fs.readdirSync(path.join(uploadsDir, "ocr-inputs"));
  } catch {
    return [];
  }
}

// ---------- authn / authz ----------

// P58: these tests inspect the throwaway SQLite file directly; skipped on a PostgreSQL run (TEST_DATABASE_URL).
const suite = process.env.TEST_DATABASE_URL ? describe.skip : describe;

suite("OCR uploads — authentication and authorization", () => {
  test("anonymous → 401", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const r = await upload(pamphletId, "", pngFile());
    expect(r.status).toBe(401);
  });

  test("non-author → 403 with the Persian message; unknown pamphlet → 404; missing pamphletId → 400", async () => {
    const author = await newUser();
    const other = await newUser();
    const pamphletId = await newPamphlet(author.cookie);

    const forbidden = await upload(pamphletId, other.cookie, pngFile());
    expect(forbidden.status).toBe(403);
    expect(forbidden.data.error).toBe("فقط نویسندهٔ جزوه می‌تواند تصویر بارگذاری کند");

    const missing = await upload("missing", author.cookie, pngFile());
    expect(missing.status).toBe(404);
    expect(missing.data.error).toBe("جزوه پیدا نشد");

    const noPamphlet = await upload(null, author.cookie, pngFile());
    expect(noPamphlet.status).toBe(400);
    expect(noPamphlet.data.error).toBe("pamphletId الزامی است");
  });
});

// ---------- validation ----------

suite("OCR uploads — multipart validation", () => {
  test("non-image declared type → 415; spoofed magic bytes → 415", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);

    const text = await upload(pamphletId, author.cookie, pngFile(PNG_BODY, "x.txt", "text/plain"));
    expect(text.status).toBe(415);
    expect(text.data.error).toBe("این نوع فایل برای تبدیل پشتیبانی نمی‌شود");

    // A PDF declared as a PNG: the declared type passes, the sniffed one does not.
    const spoofed = await upload(pamphletId, author.cookie, pngFile(PDF_BODY));
    expect(spoofed.status).toBe(415);
    expect(spoofed.data.error).toBe("نوع فایل تشخیص داده نشد");
  });

  test("oversize → 400; empty → 400", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);

    const big = await upload(
      pamphletId,
      author.cookie,
      pngFile(Buffer.alloc(OCR_MAX_IMAGE_BYTES + 1), "big.png")
    );
    expect(big.status).toBe(400);
    expect(big.data.error).toBe("حجم تصویر حداکثر ۱۰ مگابایت است");

    const empty = await upload(pamphletId, author.cookie, pngFile(Buffer.alloc(0), "empty.png"));
    expect(empty.status).toBe(400);
    expect(empty.data.error).toBe("فایل خالی است");
  });

  test("no file part → 400", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const fd = new FormData();
    fd.append("pamphletId", pamphletId);
    const r = await api<{ error: string }>(baseUrl(), "/api/v1/ocr/uploads", {
      method: "POST",
      cookie: author.cookie,
      body: fd,
    });
    expect(r.status).toBe(400);
    expect(r.data.error).toBe("فایلی ارسال نشده است");
  });

  test("failed validation leaves no file behind", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const before = ocrInputFiles();

    expect((await upload(pamphletId, author.cookie, pngFile(PDF_BODY))).status).toBe(415);
    expect((await upload(pamphletId, author.cookie, pngFile(Buffer.alloc(0)))).status).toBe(400);
    expect(
      (await upload(pamphletId, author.cookie, pngFile(Buffer.alloc(OCR_MAX_IMAGE_BYTES + 1)))).status
    ).toBe(400);

    expect(ocrInputFiles()).toEqual(before);
  });
});

// ---------- happy path ----------

suite("OCR uploads — happy path", () => {
  test("author upload → 201 { uploadId, fileName, sizeBytes }, row owned by the uploader, file stored", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);

    const r = await upload(pamphletId, author.cookie, pngFile());
    expect(r.status).toBe(201);
    expect(r.data.uploadId).toBeTruthy();
    expect(r.data.fileName).toBe("page.png");
    expect(r.data.sizeBytes).toBe(PNG_BODY.length);

    const row = await db.ocrUpload.findUniqueOrThrow({ where: { id: r.data.uploadId } });
    expect(row.userId).toBe(author.user.id);
    expect(row.contentType).toBe("image/png");
    expect(row.fileName).toBe("page.png");
    expect(row.sizeBytes).toBe(PNG_BODY.length);
    expect(row.consumedByJobId).toBeNull();

    const stored = fs.readFileSync(path.join(uploadsDir, "ocr-inputs", row.storageKey));
    expect(stored.equals(PNG_BODY)).toBe(true);
  });
});

// ---------- rate limit ----------

suite("OCR uploads — rate limit", () => {
  test("21st upload in the hour → 429 with Retry-After", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);

    for (let i = 0; i < 20; i++) {
      const r = await upload(pamphletId, author.cookie, pngFile());
      expect(r.status, `upload #${i + 1}`).toBe(201);
    }

    const blocked = await upload(pamphletId, author.cookie, pngFile());
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBe("3600");
  });
});

// ---------- no orphan file when the DB write fails ----------

suite("OCR uploads — no orphan file on DB failure", () => {
  test("a failing OcrUpload insert removes the stored file", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const before = ocrInputFiles();

    // Deterministic DB failure after the file is written: hide the table for
    // this one request. The schema is restored in finally so the shared run
    // (fileParallelism: false) continues cleanly even if the assertion fails.
    let renamed = false;
    try {
      await db.$executeRawUnsafe('ALTER TABLE "OcrUpload" RENAME TO "OcrUpload_orphan_test"');
      renamed = true;
      const r = await upload(pamphletId, author.cookie, pngFile());
      expect(r.status).toBe(500);
    } finally {
      if (renamed) {
        await db.$executeRawUnsafe('ALTER TABLE "OcrUpload_orphan_test" RENAME TO "OcrUpload"');
      }
    }

    expect(ocrInputFiles()).toEqual(before);
  });
});
