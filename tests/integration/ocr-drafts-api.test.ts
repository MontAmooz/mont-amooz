// Integration tests — P31.5 OCR draft review API (GET/PATCH/pages/apply/discard).
// Draft rows, pages and versions are created through the run's throwaway SQLite
// DB with Prisma (the same DB the ephemeral server uses, created by
// tests/global-setup.ts); every request goes through the real HTTP routes.
// The DB path is asserted to be /tmp/oeg-test-*.db before any write.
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

let db: PrismaClient;
const createdUserIds: string[] = [];
const createdPamphletIds: string[] = [];

beforeAll(async () => {
  const dbPath = throwawayDbPath();
  expect(dbPath).toMatch(/^\/tmp\/oeg-test-\d+\.db$/);
  db = new PrismaClient({ datasourceUrl: `file:${dbPath}` });
});

afterAll(async () => {
  if (!db) return;
  // FK order: jobs cascade to pages/drafts; rate-limit rows are keyed by user.
  await db.ocrJob.deleteMany({ where: { requestedById: { in: createdUserIds } } });
  await db.pamphlet.deleteMany({ where: { id: { in: createdPamphletIds } } });
  await db.user.deleteMany({ where: { id: { in: createdUserIds } } });
  await db.rateLimitAttempt.deleteMany({
    where: { key: { in: createdUserIds.map((id) => `ocr-apply:${id}`) } },
  });
  await db.$disconnect();
});

// ---------- fixtures ----------

async function newUser() {
  const user = await registerUser(baseUrl());
  createdUserIds.push(user.user.id);
  return user;
}

async function newPamphlet(cookie: string): Promise<string> {
  const id = await createPamphlet(baseUrl(), cookie);
  createdPamphletIds.push(id);
  return id;
}

/** Long enough to pass the apply minimum (30 chars). */
const DEFAULT_MARKDOWN =
  "# فصل اول\n\nاین متن برای اعمال پیش‌نویس در تست است و بیش از سی نویسه دارد.";

interface DraftPageSpec {
  pageNumber: number;
  markdown?: string;
  blocks?: Array<Record<string, unknown>>;
  confidence?: number;
  warnings?: string[];
}

function defaultBlocks(pageNumber: number) {
  return [
    {
      id: `p${pageNumber}-b01`,
      type: "paragraph",
      markdown: `متن صفحهٔ ${pageNumber}`,
      confidence: 0.9,
      source: "ocr",
    },
  ];
}

/** One job + its draft (and optional DONE pages) in an arbitrary state. */
async function newDraft(opts: {
  userId: string;
  pamphletId: string;
  jobStatus?: string;
  draftStatus?: string;
  revision?: number;
  markdown?: string;
  partial?: boolean;
  warningCount?: number;
  baseVersionNumber?: number;
  pages?: DraftPageSpec[];
}): Promise<{ jobId: string; draftId: string; baseVersionNumber: number }> {
  const latest = await db.pamphletVersion.findFirstOrThrow({
    where: { pamphletId: opts.pamphletId },
    orderBy: { versionNumber: "desc" },
    select: { versionNumber: true },
  });
  const baseVersionNumber = opts.baseVersionNumber ?? latest.versionNumber;
  const job = await db.ocrJob.create({
    data: {
      pamphletId: opts.pamphletId,
      requestedById: opts.userId,
      status: opts.jobStatus ?? "SUCCEEDED",
      finishedAt: new Date(),
    },
    select: { id: true },
  });
  for (const page of opts.pages ?? []) {
    await db.ocrPage.create({
      data: {
        jobId: job.id,
        pageNumber: page.pageNumber,
        status: "DONE",
        markdown: page.markdown ?? `متن صفحهٔ ${page.pageNumber}`,
        blocks: JSON.stringify(page.blocks ?? defaultBlocks(page.pageNumber)),
        confidence: page.confidence ?? 0.9,
        warnings: JSON.stringify(page.warnings ?? []),
      },
    });
  }
  const draft = await db.ocrDraft.create({
    data: {
      jobId: job.id,
      pamphletId: opts.pamphletId,
      baseVersionNumber,
      status: opts.draftStatus ?? "DRAFT",
      revision: opts.revision ?? 0,
      markdown: opts.markdown ?? DEFAULT_MARKDOWN,
      partial: opts.partial ?? false,
      warningCount: opts.warningCount ?? 0,
    },
    select: { id: true },
  });
  return { jobId: job.id, draftId: draft.id, baseVersionNumber };
}

function draftPath(id: string, sub = ""): string {
  return `/api/v1/ocr/drafts/${id}${sub}`;
}

const APPLY_BODY = { expectedRevision: 0, confirm: true, changeSummary: "بازسازی از پیوست" };

// ---------- 401 ----------

// P58: these tests inspect the throwaway SQLite file directly; skipped on a PostgreSQL run (TEST_DATABASE_URL).
const suite = process.env.TEST_DATABASE_URL ? describe.skip : describe;

suite("OCR drafts — authentication", () => {
  test("every draft route is 401 for anonymous callers", async () => {
    const cases: Array<[string, string, unknown]> = [
      ["GET", draftPath("missing"), undefined],
      ["PATCH", draftPath("missing"), { expectedRevision: 0 }],
      ["GET", draftPath("missing", "/pages/1"), undefined],
      ["POST", draftPath("missing", "/apply"), APPLY_BODY],
      ["POST", draftPath("missing", "/discard"), undefined],
    ];
    for (const [method, path, json] of cases) {
      const r = await api(baseUrl(), path, { method, json });
      expect(r.status, `${method} ${path}`).toBe(401);
    }
  });
});

// ---------- GET ----------

suite("OCR drafts — GET /ocr/drafts/[id]", () => {
  test("author 200 with pages, warnings and edits; admin 200; another user 404", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const { draftId } = await newDraft({
      userId: author.user.id,
      pamphletId,
      pages: [
        { pageNumber: 1, warnings: ["FORMULA_MISMATCH"] },
        { pageNumber: 2, confidence: 0.4, warnings: ["LOW_CONFIDENCE_PAGE"] },
      ],
    });
    await db.ocrDraft.update({
      where: { id: draftId },
      data: {
        pageState: JSON.stringify({
          "1": { accepted: ["p1-b01"], rejected: [], editedMarkdown: "ویرایش" },
          "2": { accepted: [], rejected: ["p2-b01"] },
        }),
      },
    });

    const mine = await api<Record<string, any>>(baseUrl(), draftPath(draftId), {
      cookie: author.cookie,
    });
    expect(mine.status).toBe(200);
    expect(mine.data.id).toBe(draftId);
    expect(mine.data.status).toBe("DRAFT");
    expect(mine.data.jobStatus).toBe("SUCCEEDED");
    expect(mine.data.revision).toBe(0);
    expect(mine.data.markdown).toBe(DEFAULT_MARKDOWN);
    expect(mine.data.baseVersion.versionNumber).toBe(1);
    expect(mine.data.warnings).toEqual(["FORMULA_MISMATCH", "LOW_CONFIDENCE_PAGE"]);
    expect(mine.data.pages).toEqual([
      { pageNumber: 1, confidence: 0.9, warnings: ["FORMULA_MISMATCH"], hasEdits: true },
      { pageNumber: 2, confidence: 0.4, warnings: ["LOW_CONFIDENCE_PAGE"], hasEdits: false },
    ]);
    expect(mine.data.appliedVersionId).toBeNull();

    const adminCookie = await loginAs(baseUrl(), DEMO_USERS.founder.email);
    const asAdmin = await api(baseUrl(), draftPath(draftId), { cookie: adminCookie });
    expect(asAdmin.status).toBe(200);

    const other = await newUser();
    const hidden = await api(baseUrl(), draftPath(draftId), { cookie: other.cookie });
    expect(hidden.status).toBe(404);
  });

  test("unknown id → 404", async () => {
    const user = await newUser();
    const r = await api(baseUrl(), draftPath("missing"), { cookie: user.cookie });
    expect(r.status).toBe(404);
  });
});

// ---------- PATCH ----------

suite("OCR drafts — PATCH /ocr/drafts/[id]", () => {
  test("author edit bumps the revision and records editedBy", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const { draftId } = await newDraft({ userId: author.user.id, pamphletId });

    const r = await api<Record<string, any>>(baseUrl(), draftPath(draftId), {
      method: "PATCH",
      cookie: author.cookie,
      json: { expectedRevision: 0, markdown: "متن ویرایش‌شدهٔ نویسنده که بیش از سی نویسه است." },
    });
    expect(r.status).toBe(200);
    expect(r.data.revision).toBe(1);
    expect(r.data.markdown).toBe("متن ویرایش‌شدهٔ نویسنده که بیش از سی نویسه است.");

    const row = await db.ocrDraft.findUniqueOrThrow({ where: { id: draftId } });
    expect(row.revision).toBe(1);
    expect(row.editedById).toBe(author.user.id);
  });

  test("stale expectedRevision → 409 REVISION_CONFLICT with the real revision", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const { draftId } = await newDraft({
      userId: author.user.id,
      pamphletId,
      revision: 4,
    });

    const r = await api<Record<string, any>>(baseUrl(), draftPath(draftId), {
      method: "PATCH",
      cookie: author.cookie,
      json: { expectedRevision: 3, markdown: "متن دیگر" },
    });
    expect(r.status).toBe(409);
    expect(r.data.code).toBe("REVISION_CONFLICT");
    expect(r.data.currentRevision).toBe(4);
  });

  test("expectedRevision must be an integer: missing, string and fraction → 400", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const { draftId } = await newDraft({ userId: author.user.id, pamphletId });

    for (const expectedRevision of [undefined, "0", 0.5, -1]) {
      const r = await api(baseUrl(), draftPath(draftId), {
        method: "PATCH",
        cookie: author.cookie,
        json: { expectedRevision, markdown: "متن" },
      });
      expect(r.status, `expectedRevision=${String(expectedRevision)}`).toBe(400);
    }
    // Nothing was written by the rejected requests.
    expect((await db.ocrDraft.findUniqueOrThrow({ where: { id: draftId } })).revision).toBe(0);
  });

  test("pageState is a full replacement keyed by existing page numbers", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const { draftId } = await newDraft({
      userId: author.user.id,
      pamphletId,
      pages: [{ pageNumber: 1 }, { pageNumber: 2 }],
    });

    const good = await api(baseUrl(), draftPath(draftId), {
      method: "PATCH",
      cookie: author.cookie,
      json: {
        expectedRevision: 0,
        pageState: {
          "1": { accepted: ["p1-b01"], rejected: [] },
          "2": { accepted: [], rejected: ["p2-b01"], editedMarkdown: "دستی" },
        },
      },
    });
    expect(good.status).toBe(200);
    const row = await db.ocrDraft.findUniqueOrThrow({ where: { id: draftId } });
    expect(JSON.parse(row.pageState!)).toEqual({
      "1": { accepted: ["p1-b01"], rejected: [] },
      "2": { accepted: [], rejected: ["p2-b01"], editedMarkdown: "دستی" },
    });

    const badPage = await api(baseUrl(), draftPath(draftId), {
      method: "PATCH",
      cookie: author.cookie,
      json: { expectedRevision: 1, pageState: { "9": { accepted: [], rejected: [] } } },
    });
    expect(badPage.status).toBe(400);
    const overlap = await api(baseUrl(), draftPath(draftId), {
      method: "PATCH",
      cookie: author.cookie,
      json: {
        expectedRevision: 1,
        pageState: { "1": { accepted: ["x"], rejected: ["x"] } },
      },
    });
    expect(overlap.status).toBe(400);
  });

  test("markdown over the 1 MB cap → 400", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const { draftId } = await newDraft({ userId: author.user.id, pamphletId });

    const r = await api(baseUrl(), draftPath(draftId), {
      method: "PATCH",
      cookie: author.cookie,
      json: { expectedRevision: 0, markdown: "x".repeat(1024 * 1024 + 1) },
    });
    expect(r.status).toBe(400);
  });

  test("another user 403; admin 403 (read-only); not-ready job 409", async () => {
    const author = await newUser();
    const other = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const { draftId } = await newDraft({ userId: author.user.id, pamphletId });

    const forbidden = await api(baseUrl(), draftPath(draftId), {
      method: "PATCH",
      cookie: other.cookie,
      json: { expectedRevision: 0, markdown: "x" },
    });
    expect(forbidden.status).toBe(403);

    const adminCookie = await loginAs(baseUrl(), DEMO_USERS.founder.email);
    const asAdmin = await api(baseUrl(), draftPath(draftId), {
      method: "PATCH",
      cookie: adminCookie,
      json: { expectedRevision: 0, markdown: "x" },
    });
    expect(asAdmin.status).toBe(403);

    const queued = await newDraft({
      userId: author.user.id,
      pamphletId,
      jobStatus: "QUEUED",
      markdown: "",
    });
    const notReady = await api<Record<string, any>>(baseUrl(), draftPath(queued.draftId), {
      method: "PATCH",
      cookie: author.cookie,
      json: { expectedRevision: 0, markdown: "x" },
    });
    expect(notReady.status).toBe(409);
    expect(notReady.data.code).toBe("DRAFT_NOT_READY");
  });

  test("an applied draft can never be edited", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const { draftId } = await newDraft({
      userId: author.user.id,
      pamphletId,
      draftStatus: "APPLIED",
      revision: 2,
    });
    const r = await api<Record<string, any>>(baseUrl(), draftPath(draftId), {
      method: "PATCH",
      cookie: author.cookie,
      json: { expectedRevision: 2, markdown: "x" },
    });
    expect(r.status).toBe(409);
    expect(r.data.code).toBe("REVISION_CONFLICT");
  });
});

// ---------- pages ----------

suite("OCR drafts — GET /ocr/drafts/[id]/pages/[pageNumber]", () => {
  test("author and admin 200 with blocks + state; another user 404; unknown page 404", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const { draftId } = await newDraft({
      userId: author.user.id,
      pamphletId,
      pages: [{ pageNumber: 1, confidence: 0.51, warnings: ["FORMULA_MISMATCH"] }],
    });
    await db.ocrDraft.update({
      where: { id: draftId },
      data: {
        pageState: JSON.stringify({
          "1": { accepted: ["p1-b01"], rejected: [], editedMarkdown: null },
        }),
      },
    });

    const mine = await api<Record<string, any>>(baseUrl(), draftPath(draftId, "/pages/1"), {
      cookie: author.cookie,
    });
    expect(mine.status).toBe(200);
    expect(mine.data.pageNumber).toBe(1);
    expect(mine.data.confidence).toBe(0.51);
    expect(mine.data.warnings).toEqual(["FORMULA_MISMATCH"]);
    expect(mine.data.state).toEqual({ accepted: ["p1-b01"], rejected: [] });
    expect(mine.data.blocks[0].id).toBe("p1-b01");

    const adminCookie = await loginAs(baseUrl(), DEMO_USERS.founder.email);
    const asAdmin = await api(baseUrl(), draftPath(draftId, "/pages/1"), { cookie: adminCookie });
    expect(asAdmin.status).toBe(200);

    const other = await newUser();
    const hidden = await api(baseUrl(), draftPath(draftId, "/pages/1"), { cookie: other.cookie });
    expect(hidden.status).toBe(404);

    const missing = await api(baseUrl(), draftPath(draftId, "/pages/2"), { cookie: author.cookie });
    expect(missing.status).toBe(404);

    const invalid = await api(baseUrl(), draftPath(draftId, "/pages/abc"), {
      cookie: author.cookie,
    });
    expect(invalid.status).toBe(400);
  });
});

// ---------- apply ----------

suite("OCR drafts — POST /ocr/drafts/[id]/apply", () => {
  test("happy path: creates base+1, contribution and marks the draft applied", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const { draftId, jobId } = await newDraft({ userId: author.user.id, pamphletId });

    const before = await db.contribution.findUnique({
      where: { pamphletId_userId: { pamphletId, userId: author.user.id } },
    });

    const r = await api<Record<string, any>>(baseUrl(), draftPath(draftId, "/apply"), {
      method: "POST",
      cookie: author.cookie,
      json: { ...APPLY_BODY, expectedRevision: 0 },
    });
    expect(r.status).toBe(201);
    expect(r.data.draftStatus).toBe("APPLIED");
    expect(r.data.versionNumber).toBe(2);

    const version = await db.pamphletVersion.findUniqueOrThrow({
      where: { id: r.data.versionId },
    });
    expect(version.versionNumber).toBe(2);
    expect(version.content).toBe(DEFAULT_MARKDOWN);
    expect(version.createdById).toBe(author.user.id);

    const draft = await db.ocrDraft.findUniqueOrThrow({ where: { id: draftId } });
    expect(draft.status).toBe("APPLIED");
    expect(draft.revision).toBe(1);
    expect(draft.appliedVersionId).toBe(r.data.versionId);
    expect(draft.appliedVersionNumber).toBe(2);
    expect(draft.approvedById).toBe(author.user.id);
    expect(draft.approvedAt).not.toBeNull();

    const after = await db.contribution.findUniqueOrThrow({
      where: { pamphletId_userId: { pamphletId, userId: author.user.id } },
    });
    expect(after.score).toBeGreaterThan(before?.score ?? 0);

    // The job itself is untouched by apply.
    expect((await db.ocrJob.findUniqueOrThrow({ where: { id: jobId } })).status).toBe("SUCCEEDED");
  });

  test("double apply: the second request → 409 ALREADY_APPLIED, exactly one version", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const { draftId } = await newDraft({ userId: author.user.id, pamphletId });

    const first = await api(baseUrl(), draftPath(draftId, "/apply"), {
      method: "POST",
      cookie: author.cookie,
      json: APPLY_BODY,
    });
    expect(first.status).toBe(201);

    const second = await api<Record<string, any>>(baseUrl(), draftPath(draftId, "/apply"), {
      method: "POST",
      cookie: author.cookie,
      json: APPLY_BODY,
    });
    expect(second.status).toBe(409);
    expect(second.data.code).toBe("ALREADY_APPLIED");
    expect(
      await db.pamphletVersion.count({ where: { pamphletId, versionNumber: 2 } })
    ).toBe(1);
  });

  test("revision conflict → 409 REVISION_CONFLICT and the draft is untouched", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const { draftId } = await newDraft({ userId: author.user.id, pamphletId, revision: 2 });

    const r = await api<Record<string, any>>(baseUrl(), draftPath(draftId, "/apply"), {
      method: "POST",
      cookie: author.cookie,
      json: { ...APPLY_BODY, expectedRevision: 1 },
    });
    expect(r.status).toBe(409);
    expect(r.data.code).toBe("REVISION_CONFLICT");
    expect(r.data.currentRevision).toBe(2);
    const draft = await db.ocrDraft.findUniqueOrThrow({ where: { id: draftId } });
    expect(draft.status).toBe("DRAFT");
    expect(draft.revision).toBe(2);
  });

  test("stale base → 409 STALE_BASE, no version created and the CAS rolled back", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const { draftId } = await newDraft({ userId: author.user.id, pamphletId });
    // Someone publishes version 2 after the draft was based on version 1.
    await db.pamphletVersion.create({
      data: {
        pamphletId,
        versionNumber: 2,
        content: "نسخهٔ جدیدتر که پیش‌نویس از آن بی‌خبر است",
        createdById: author.user.id,
      },
    });

    const r = await api<Record<string, any>>(baseUrl(), draftPath(draftId, "/apply"), {
      method: "POST",
      cookie: author.cookie,
      json: APPLY_BODY,
    });
    expect(r.status).toBe(409);
    expect(r.data.code).toBe("STALE_BASE");
    expect(r.data.latestVersionNumber).toBe(2);
    expect(r.data.latestVersionId).toBeTruthy();

    const draft = await db.ocrDraft.findUniqueOrThrow({ where: { id: draftId } });
    expect(draft.status).toBe("DRAFT"); // the CAS was rolled back
    expect(draft.revision).toBe(0);
    expect(await db.pamphletVersion.count({ where: { pamphletId } })).toBe(2);
  });

  test("warnings require acknowledgment (400), then apply succeeds", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const { draftId } = await newDraft({
      userId: author.user.id,
      pamphletId,
      warningCount: 2,
    });

    const blocked = await api<Record<string, any>>(baseUrl(), draftPath(draftId, "/apply"), {
      method: "POST",
      cookie: author.cookie,
      json: APPLY_BODY,
    });
    expect(blocked.status).toBe(400);
    expect(blocked.data.code).toBe("WARNINGS_NOT_ACKNOWLEDGED");

    const acknowledged = await api(baseUrl(), draftPath(draftId, "/apply"), {
      method: "POST",
      cookie: author.cookie,
      json: { ...APPLY_BODY, acknowledgedWarnings: true },
    });
    expect(acknowledged.status).toBe(201);
  });

  test("input guards: confirm, expectedRevision, short markdown, long summary", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const { draftId } = await newDraft({ userId: author.user.id, pamphletId });

    const noConfirm = await api(baseUrl(), draftPath(draftId, "/apply"), {
      method: "POST",
      cookie: author.cookie,
      json: { expectedRevision: 0 },
    });
    expect(noConfirm.status).toBe(400);

    const badRevision = await api(baseUrl(), draftPath(draftId, "/apply"), {
      method: "POST",
      cookie: author.cookie,
      json: { ...APPLY_BODY, expectedRevision: "0" },
    });
    expect(badRevision.status).toBe(400);

    const longSummary = await api(baseUrl(), draftPath(draftId, "/apply"), {
      method: "POST",
      cookie: author.cookie,
      json: { ...APPLY_BODY, changeSummary: "x".repeat(201) },
    });
    expect(longSummary.status).toBe(400);

    const short = await newDraft({
      userId: author.user.id,
      pamphletId,
      markdown: "کوتاه",
    });
    const shortMarkdown = await api(baseUrl(), draftPath(short.draftId, "/apply"), {
      method: "POST",
      cookie: author.cookie,
      json: APPLY_BODY,
    });
    expect(shortMarkdown.status).toBe(400);
  });

  test("another user 403; admin 403; not-ready job 409", async () => {
    const author = await newUser();
    const other = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const { draftId } = await newDraft({ userId: author.user.id, pamphletId });

    const forbidden = await api(baseUrl(), draftPath(draftId, "/apply"), {
      method: "POST",
      cookie: other.cookie,
      json: APPLY_BODY,
    });
    expect(forbidden.status).toBe(403);

    const adminCookie = await loginAs(baseUrl(), DEMO_USERS.founder.email);
    const asAdmin = await api(baseUrl(), draftPath(draftId, "/apply"), {
      method: "POST",
      cookie: adminCookie,
      json: APPLY_BODY,
    });
    expect(asAdmin.status).toBe(403);

    const queued = await newDraft({
      userId: author.user.id,
      pamphletId,
      jobStatus: "QUEUED",
      markdown: "",
    });
    const notReady = await api<Record<string, any>>(baseUrl(), draftPath(queued.draftId, "/apply"), {
      method: "POST",
      cookie: author.cookie,
      json: APPLY_BODY,
    });
    expect(notReady.status).toBe(409);
    expect(notReady.data.code).toBe("DRAFT_NOT_READY");
  });

  test("unknown id → 404", async () => {
    const author = await newUser();
    const r = await api(baseUrl(), draftPath("missing", "/apply"), {
      method: "POST",
      cookie: author.cookie,
      json: APPLY_BODY,
    });
    expect(r.status).toBe(404);
  });

  test("apply failure mapping: P2002 → 409 VERSION_CONFLICT, busy → 503 DB_BUSY", async () => {
    // The helper imports the app DB singleton; point it at the throwaway DB
    // before the dynamic import so the dev DB is never opened.
    process.env.DATABASE_URL = `file:${throwawayDbPath()}`;
    const { classifyApplyFailure } = await import("../../src/lib/server/ocr-drafts");

    const unique = classifyApplyFailure({ code: "P2002" });
    expect(unique?.code).toBe("VERSION_CONFLICT");
    expect(unique?.status).toBe(409);

    const writeConflict = classifyApplyFailure({ code: "P2034" });
    expect(writeConflict?.code).toBe("DB_BUSY");
    expect(writeConflict?.status).toBe(503);

    const busy = classifyApplyFailure(new Error("SQLITE_BUSY: database is locked"));
    expect(busy?.code).toBe("DB_BUSY");

    expect(classifyApplyFailure(new Error("boom"))).toBeNull();
  });
});

// ---------- discard ----------

suite("OCR drafts — POST /ocr/drafts/[id]/discard", () => {
  test("author discards once; a second discard and an apply after it → 409", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const { draftId } = await newDraft({ userId: author.user.id, pamphletId });

    const r = await api<Record<string, any>>(baseUrl(), draftPath(draftId, "/discard"), {
      method: "POST",
      cookie: author.cookie,
    });
    expect(r.status).toBe(200);
    expect(r.data).toEqual({ status: "DISCARDED" });
    expect((await db.ocrDraft.findUniqueOrThrow({ where: { id: draftId } })).status).toBe(
      "DISCARDED"
    );

    const again = await api<Record<string, any>>(baseUrl(), draftPath(draftId, "/discard"), {
      method: "POST",
      cookie: author.cookie,
    });
    expect(again.status).toBe(409);
    expect(again.data.code).toBe("DRAFT_NOT_DRAFT");

    const apply = await api<Record<string, any>>(baseUrl(), draftPath(draftId, "/apply"), {
      method: "POST",
      cookie: author.cookie,
      json: APPLY_BODY,
    });
    expect(apply.status).toBe(409);
    expect(apply.data.code).toBe("REVISION_CONFLICT");
  });

  test("an applied draft cannot be discarded", async () => {
    const author = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const { draftId } = await newDraft({
      userId: author.user.id,
      pamphletId,
      draftStatus: "APPLIED",
    });
    const r = await api<Record<string, any>>(baseUrl(), draftPath(draftId, "/discard"), {
      method: "POST",
      cookie: author.cookie,
    });
    expect(r.status).toBe(409);
    expect(r.data.code).toBe("ALREADY_APPLIED");
  });

  test("another user 403; admin 403; not-ready job 409; unknown id 404", async () => {
    const author = await newUser();
    const other = await newUser();
    const pamphletId = await newPamphlet(author.cookie);
    const { draftId } = await newDraft({ userId: author.user.id, pamphletId });

    const forbidden = await api(baseUrl(), draftPath(draftId, "/discard"), {
      method: "POST",
      cookie: other.cookie,
    });
    expect(forbidden.status).toBe(403);

    const adminCookie = await loginAs(baseUrl(), DEMO_USERS.founder.email);
    const asAdmin = await api(baseUrl(), draftPath(draftId, "/discard"), {
      method: "POST",
      cookie: adminCookie,
    });
    expect(asAdmin.status).toBe(403);

    const queued = await newDraft({
      userId: author.user.id,
      pamphletId,
      jobStatus: "QUEUED",
      markdown: "",
    });
    const notReady = await api<Record<string, any>>(baseUrl(), draftPath(queued.draftId, "/discard"), {
      method: "POST",
      cookie: author.cookie,
    });
    expect(notReady.status).toBe(409);
    expect(notReady.data.code).toBe("DRAFT_NOT_READY");

    const missing = await api(baseUrl(), draftPath("missing", "/discard"), {
      method: "POST",
      cookie: author.cookie,
    });
    expect(missing.status).toBe(404);
  });
});
