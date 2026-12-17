// Integration tests — PL-07: approved-version semantics (ADR-0018).
// Public surfaces only see approved versions; the author (and admins) also see
// drafts. Drafts are created directly in the throwaway DB because every API
// path that the author owns self-approves (PD-0001 Q1).
import { describe, test, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import { PrismaClient } from "@prisma/client";
import { api, createPamphlet, registerUser } from "../helpers/server";

const baseUrl = () => fs.readFileSync("/tmp/oeg-test-url.txt", "utf8").trim();
const pgRun = !!process.env.TEST_DATABASE_URL;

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

let db: PrismaClient;
beforeAll(() => {
  const dbPath = throwawayDbPath();
  expect(dbPath).toMatch(/^\/tmp\/oeg-test-\d+\.db$/);
  db = new PrismaClient({ datasourceUrl: `file:${dbPath}` });
});
afterAll(async () => {
  await db?.$disconnect();
});

type Detail = {
  content: string;
  latestVersionNumber: number;
  versionCount: number;
  versions: Array<{ versionNumber: number; approvedAt: string | null }>;
};

const DRAFT_MARKER = "پیش‌نویس-محرمانه-۷۲۹";
const DRAFT_CONTENT = `${DRAFT_MARKER}\n\nاین نسخه هنوز تأیید نشده است و نباید به عموم نشان داده شود.`;

// These tests manipulate the SQLite file directly (draft row), so they are
// skipped on the PostgreSQL run (docs/TESTING.md §6).
describe.skipIf(pgRun)("Approved-version semantics (PL-07)", () => {
  test("public reads see the approved version, the author sees the draft", async () => {
    const author = await registerUser(baseUrl());
    const stranger = await registerUser(baseUrl());
    const pamphletId = await createPamphlet(baseUrl(), author.cookie);

    const approved = await api<Detail>(baseUrl(), `/api/v1/pamphlets/${pamphletId}`);
    expect(approved.status).toBe(200);
    const approvedContent = approved.data.content;
    expect(approvedContent).not.toContain(DRAFT_MARKER);

    // A draft version exists in the database (e.g. a typist applied OCR, or an
    // MR created it) but is not approved yet.
    await db.pamphletVersion.create({
      data: {
        pamphletId,
        versionNumber: 2,
        content: DRAFT_CONTENT,
        changeSummary: "پیش‌نویس آزمایشی",
        createdById: author.user.id,
      },
    });

    // Anonymous and other users: approved only.
    for (const cookie of [undefined, stranger.cookie]) {
      const r = await api<Detail>(baseUrl(), `/api/v1/pamphlets/${pamphletId}`, { cookie });
      expect(r.status).toBe(200);
      expect(r.data.content).toBe(approvedContent);
      expect(r.data.latestVersionNumber).toBe(1);
      expect(r.data.versions).toHaveLength(1);
      expect(r.data.versions.every((v) => v.approvedAt !== null)).toBe(true);
    }

    // The author sees the draft, newest first, marked unapproved.
    const mine = await api<Detail>(baseUrl(), `/api/v1/pamphlets/${pamphletId}`, { cookie: author.cookie });
    expect(mine.status).toBe(200);
    expect(mine.data.content).toBe(DRAFT_CONTENT);
    expect(mine.data.latestVersionNumber).toBe(2);
    expect(mine.data.versions).toHaveLength(2);
    expect(mine.data.versions[0].approvedAt).toBeNull();
    expect(mine.data.versions[1].approvedAt).not.toBeNull();

    // Public search must not match draft content.
    const search = await api<{ items: Array<{ id: string }> }>(
      baseUrl(),
      `/api/v1/pamphlets?query=${encodeURIComponent(DRAFT_MARKER)}`
    );
    expect(search.status).toBe(200);
    expect(search.data.items.some((item) => item.id === pamphletId)).toBe(false);
  });

  test("an author-published version is approved with the author identity", async () => {
    const author = await registerUser(baseUrl());
    const pamphletId = await createPamphlet(baseUrl(), author.cookie);
    const nextContent = `${"محتوای نسخهٔ دوم برای آزمون تأیید. ".repeat(4)}`;
    const post = await api<{ versionNumber: number }>(baseUrl(), `/api/v1/pamphlets/${pamphletId}/versions`, {
      method: "POST",
      cookie: author.cookie,
      json: { content: nextContent, changeSummary: "نسخهٔ دوم" },
    });
    expect(post.status).toBe(201);
    expect(post.data.versionNumber).toBe(2);

    const row = await db.pamphletVersion.findFirst({
      where: { pamphletId, versionNumber: 2 },
      select: { approvedAt: true, approvedById: true },
    });
    expect(row?.approvedAt).not.toBeNull();
    expect(row?.approvedById).toBe(author.user.id);

    const publicView = await api<Detail>(baseUrl(), `/api/v1/pamphlets/${pamphletId}`);
    expect(publicView.data.content).toContain("محتوای نسخهٔ دوم برای آزمون تأیید");
    expect(publicView.data.latestVersionNumber).toBe(2);
  });

  test("a fork copies the approved content, not the draft", async () => {
    const author = await registerUser(baseUrl());
    const forker = await registerUser(baseUrl());
    const pamphletId = await createPamphlet(baseUrl(), author.cookie);
    const approvedContent = (await api<Detail>(baseUrl(), `/api/v1/pamphlets/${pamphletId}`)).data.content;
    await db.pamphletVersion.create({
      data: { pamphletId, versionNumber: 2, content: DRAFT_CONTENT, createdById: author.user.id },
    });

    const fork = await api<{ id: string }>(baseUrl(), `/api/v1/pamphlets/${pamphletId}/fork`, {
      method: "POST",
      cookie: forker.cookie,
    });
    expect(fork.status).toBe(201);
    const forkView = await api<Detail>(baseUrl(), `/api/v1/pamphlets/${fork.data.id}`, { cookie: forker.cookie });
    expect(forkView.data.content).toBe(approvedContent);
    expect(forkView.data.content).not.toContain(DRAFT_MARKER);
  });

  test("the library version badge uses the approved version", async () => {
    const author = await registerUser(baseUrl());
    const reader = await registerUser(baseUrl());
    const pamphletId = await createPamphlet(baseUrl(), author.cookie);
    await db.pamphletVersion.create({
      data: { pamphletId, versionNumber: 2, content: DRAFT_CONTENT, createdById: author.user.id },
    });

    expect(
      (await api(baseUrl(), "/api/v1/library", { method: "POST", cookie: reader.cookie, json: { pamphletId } })).status
    ).toBe(201);
    const list = await api<{ items: Array<{ pamphletId: string; versionNumber: number | null }> }>(
      baseUrl(),
      "/api/v1/library",
      { cookie: reader.cookie }
    );
    const item = list.data.items.find((i) => i.pamphletId === pamphletId);
    expect(item?.versionNumber).toBe(1);
  });
});
