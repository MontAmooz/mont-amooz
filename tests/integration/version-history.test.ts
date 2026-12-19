// Integration tests — PL-08: version history and two-version diff (ADR-0018).
// Approved versions are public; drafts stay with the author/admin.
import { describe, test, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import { PrismaClient } from "@prisma/client";
import { api, createPamphlet, registerUser } from "../helpers/server";

const baseUrl = () => fs.readFileSync("/tmp/oeg-test-url.txt", "utf8").trim();
const pgRun = !!process.env.TEST_DATABASE_URL;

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
  // PostgreSQL runs have no throwaway SQLite file; the db is only needed by
  // the SQLite-only "drafts" describe, which is skipped on a PostgreSQL run.
  if (pgRun) return;
  db = new PrismaClient({ datasourceUrl: `file:${throwawayDbPath()}` });
});
afterAll(async () => {
  await db?.$disconnect();
});

interface VersionRow {
  versionNumber: number;
  approvedAt: string | null;
}
interface Diff {
  added: string[];
  removed: string[];
  addedCount: number;
  removedCount: number;
}

const v2Content = `## بخش دوم\n\n${"محتوای نسخهٔ دوم برای مقایسه. ".repeat(4)}`;

describe("Version history (PL-08)", () => {
  test("lists approved versions and diffs them for anonymous readers", async () => {
    const author = await registerUser(baseUrl());
    const pamphletId = await createPamphlet(baseUrl(), author.cookie);
    expect(
      (
        await api(baseUrl(), `/api/v1/pamphlets/${pamphletId}/versions`, {
          method: "POST",
          cookie: author.cookie,
          json: { content: v2Content, changeSummary: "نسخهٔ دوم" },
        })
      ).status
    ).toBe(201);

    const list = await api<{ versions: VersionRow[]; currentVersionNumber: number }>(
      baseUrl(),
      `/api/v1/pamphlets/${pamphletId}/versions`
    );
    expect(list.status).toBe(200);
    expect(list.data.versions).toHaveLength(2);
    expect(list.data.versions.every((v) => v.approvedAt !== null)).toBe(true);
    expect(list.data.currentVersionNumber).toBe(2);

    const diff = await api<Diff>(baseUrl(), `/api/v1/pamphlets/${pamphletId}/diff?from=1&to=2`);
    expect(diff.status).toBe(200);
    expect(diff.data.addedCount).toBeGreaterThan(0);
    expect(diff.data.added.join("\n")).toContain("محتوای نسخهٔ دوم برای مقایسه");
  });

  test("rejects invalid or unknown comparisons", async () => {
    const author = await registerUser(baseUrl());
    const pamphletId = await createPamphlet(baseUrl(), author.cookie);
    expect((await api(baseUrl(), `/api/v1/pamphlets/${pamphletId}/diff?from=0&to=1`)).status).toBe(400);
    expect((await api(baseUrl(), `/api/v1/pamphlets/${pamphletId}/diff?from=1&to=1`)).status).toBe(400);
    expect((await api(baseUrl(), `/api/v1/pamphlets/${pamphletId}/diff?from=1&to=99`)).status).toBe(404);
  });

  // Manipulates the SQLite file directly (draft insert), so SQLite-only.
  describe.skipIf(pgRun)("drafts", () => {
    test("a draft is hidden from strangers (list and diff) and visible to the author", async () => {
      const author = await registerUser(baseUrl());
      const pamphletId = await createPamphlet(baseUrl(), author.cookie);
      await db.pamphletVersion.create({
        data: {
          pamphletId,
          versionNumber: 2,
          content: `## پیش‌نویس\n\n${"متن پیش‌نویس محرمانه. ".repeat(4)}`,
          createdById: author.user.id,
        },
      });

      const publicList = await api<{ versions: VersionRow[] }>(baseUrl(), `/api/v1/pamphlets/${pamphletId}/versions`);
      expect(publicList.data.versions).toHaveLength(1);

      const authorList = await api<{ versions: VersionRow[] }>(baseUrl(), `/api/v1/pamphlets/${pamphletId}/versions`, {
        cookie: author.cookie,
      });
      expect(authorList.data.versions).toHaveLength(2);
      expect(authorList.data.versions[0].approvedAt).toBeNull();

      // A stranger gets the same 404 as a missing version, never the draft.
      expect((await api(baseUrl(), `/api/v1/pamphlets/${pamphletId}/diff?from=1&to=2`)).status).toBe(404);
      const authorDiff = await api<Diff>(baseUrl(), `/api/v1/pamphlets/${pamphletId}/diff?from=1&to=2`, {
        cookie: author.cookie,
      });
      expect(authorDiff.status).toBe(200);
      expect(authorDiff.data.added.join("\n")).toContain("متن پیش‌نویس محرمانه");
    });
  });
});
