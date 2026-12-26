// Integration tests — PL-05: personal library + independent bookmarks
// (ADR-0019). Access rules go through canReadPamphlet; a hidden pamphlet keeps
// its library entry but is unavailable (PD-0001 Q10).
import { describe, test, expect } from "vitest";
import fs from "node:fs";
import { api, createPamphlet, DEMO_USERS, loginAs, registerUser } from "../helpers/server";
import type { BookmarkItem, LibraryItem } from "@/lib/types";

const baseUrl = () => fs.readFileSync("/tmp/oeg-test-url.txt", "utf8").trim();

type LibraryList = { items: LibraryItem[]; total: number };
type BookmarkList = { items: BookmarkItem[]; total: number };

async function hideAsAdmin(pamphletId: string, hidden: boolean) {
  const admin = await loginAs(baseUrl(), DEMO_USERS.founder.email, DEMO_USERS.founder.password);
  const r = await api(baseUrl(), `/api/v1/admin/pamphlets/${pamphletId}/hide`, {
    method: "PATCH",
    cookie: admin,
    json: { hidden },
  });
  expect(r.status).toBe(200);
}

describe("Library API (PL-05)", () => {
  test("unauthenticated → 401 on every endpoint", async () => {
    for (const [path, method] of [
      ["/api/v1/library", "GET"],
      ["/api/v1/library", "POST"],
      ["/api/v1/library/whatever", "GET"],
      ["/api/v1/library/whatever", "DELETE"],
      ["/api/v1/library/whatever", "PATCH"],
      ["/api/v1/bookmarks", "GET"],
      ["/api/v1/bookmarks", "POST"],
      ["/api/v1/bookmarks/whatever", "DELETE"],
    ] as const) {
      const r = await api(baseUrl(), path, { method });
      expect(r.status, `${method} ${path}`).toBe(401);
    }
  });

  test("manual add is idempotent and shows in the list", async () => {
    const { cookie } = await registerUser(baseUrl());
    const pamphletId = await createPamphlet(baseUrl(), cookie);

    const first = await api<{ item: LibraryItem }>(baseUrl(), "/api/v1/library", {
      method: "POST",
      cookie,
      json: { pamphletId },
    });
    expect(first.status).toBe(201);
    expect(first.data.item.source).toBe("MANUAL");
    expect(first.data.item.available).toBe(true);
    expect(first.data.item.versionNumber).toBe(1);
    expect(first.data.item.unseen).toBe(true); // one version, never opened

    const second = await api(baseUrl(), "/api/v1/library", { method: "POST", cookie, json: { pamphletId } });
    expect(second.status).toBe(201);

    const list = await api<LibraryList>(baseUrl(), "/api/v1/library", { cookie });
    expect(list.status).toBe(200);
    expect(list.data.items).toHaveLength(1);
    expect(list.data.items[0].pamphletId).toBe(pamphletId);
  });

  test("a missing pamphlet cannot be added", async () => {
    const { cookie } = await registerUser(baseUrl());
    const r = await api(baseUrl(), "/api/v1/library", {
      method: "POST",
      cookie,
      json: { pamphletId: "does-not-exist" },
    });
    expect(r.status).toBe(404);
  });

  test("a hidden pamphlet: author still reads it, stranger cannot add it, existing entry becomes unavailable", async () => {
    const author = await registerUser(baseUrl());
    const stranger = await registerUser(baseUrl());
    const pamphletId = await createPamphlet(baseUrl(), author.cookie);

    // The stranger adds it while it is public.
    expect((await api(baseUrl(), "/api/v1/library", { method: "POST", cookie: stranger.cookie, json: { pamphletId } })).status).toBe(201);

    await hideAsAdmin(pamphletId, true);
    // The stranger's existing entry stops being readable through the single-entry route.
    expect((await api(baseUrl(), `/api/v1/library/${pamphletId}`, { cookie: stranger.cookie })).status).toBe(404);

    // The author's own hidden pamphlet stays readable.
    expect((await api(baseUrl(), "/api/v1/library", { method: "POST", cookie: author.cookie, json: { pamphletId } })).status).toBe(201);

    // A stranger who never added it gets the same 404 as the detail route.
    const other = await registerUser(baseUrl());
    expect((await api(baseUrl(), "/api/v1/library", { method: "POST", cookie: other.cookie, json: { pamphletId } })).status).toBe(404);

    // The existing entry survives with available=false (PD-0001 Q10).
    const list = await api<LibraryList>(baseUrl(), "/api/v1/library", { cookie: stranger.cookie });
    expect(list.data.items).toHaveLength(1);
    expect(list.data.items[0].available).toBe(false);

    // The whole suite shares one database: never leave the pamphlet hidden
    // (the seed-count and pagination tests assert the public total).
    await hideAsAdmin(pamphletId, false);
  });

  test("remove is idempotent and mark-opened updates lastOpenedAt", async () => {
    const { cookie } = await registerUser(baseUrl());
    const pamphletId = await createPamphlet(baseUrl(), cookie);
    await api(baseUrl(), "/api/v1/library", { method: "POST", cookie, json: { pamphletId } });

    const opened = await api<{ lastOpenedAt: string | null }>(baseUrl(), `/api/v1/library/${pamphletId}`, {
      method: "PATCH",
      cookie,
    });
    expect(opened.status).toBe(200);
    expect(opened.data.lastOpenedAt).not.toBeNull();

    // Opening the pamphlet marks its version seen.
    const afterOpen = await api<LibraryList>(baseUrl(), "/api/v1/library", { cookie });
    expect(afterOpen.data.items[0].unseen).toBe(false);

    // PL-10: the reading position round-trips through the single-entry API.
    const position = { sectionId: 'مقدمه', sectionIndex: 0, offset: 120, percent: 42.5, versionId: 'ver-1' };
    const saved = await api<{ progressPercent: number; position: { sectionId: string; percent: number } }>(
      baseUrl(),
      `/api/v1/library/${pamphletId}`,
      { method: "PATCH", cookie, json: { position } }
    );
    expect(saved.status).toBe(200);
    expect(saved.data.progressPercent).toBe(43);
    expect(saved.data.position.sectionId).toBe('مقدمه');
    expect(saved.data.position.percent).toBe(42.5);

    const entry = await api<{ entry: { progressPercent: number; position: { sectionId: string } } }>(
      baseUrl(),
      `/api/v1/library/${pamphletId}`,
      { cookie }
    );
    expect(entry.status).toBe(200);
    expect(entry.data.entry.progressPercent).toBe(43);
    expect(entry.data.entry.position.sectionId).toBe('مقدمه');

    const invalid = await api(baseUrl(), `/api/v1/library/${pamphletId}`, {
      method: "PATCH",
      cookie,
      json: { position: { ...position, percent: 101 } },
    });
    expect(invalid.status).toBe(400);

    const stranger = await registerUser(baseUrl());
    const empty = await api<{ entry: null }>(baseUrl(), `/api/v1/library/${pamphletId}`, { cookie: stranger.cookie });
    expect(empty.status).toBe(200);
    expect(empty.data.entry).toBeNull();

    expect((await api(baseUrl(), `/api/v1/library/${pamphletId}`, { method: "DELETE", cookie })).status).toBe(200);
    const again = await api<{ removed: boolean }>(baseUrl(), `/api/v1/library/${pamphletId}`, { method: "DELETE", cookie });
    expect(again.status).toBe(200);
    expect(again.data.removed).toBe(false);
  });

  test("single-entry GET: readable without an entry → 200 null; missing or hidden → 404 (ADR-0024)", async () => {
    const author = await registerUser(baseUrl());
    const reader = await registerUser(baseUrl());
    const pamphletId = await createPamphlet(baseUrl(), author.cookie);

    expect((await api(baseUrl(), "/api/v1/library/does-not-exist", { cookie: reader.cookie })).status).toBe(404);

    await hideAsAdmin(pamphletId, true);
    expect((await api(baseUrl(), `/api/v1/library/${pamphletId}`, { cookie: reader.cookie })).status).toBe(404);
    // The author still reads their own hidden pamphlet; no entry is still 200 null.
    const own = await api<{ entry: null }>(baseUrl(), `/api/v1/library/${pamphletId}`, { cookie: author.cookie });
    expect(own.status).toBe(200);
    expect(own.data.entry).toBeNull();
    await hideAsAdmin(pamphletId, false);
  });

  test("entries are per user", async () => {
    const a = await registerUser(baseUrl());
    const b = await registerUser(baseUrl());
    const pamphletId = await createPamphlet(baseUrl(), a.cookie);
    await api(baseUrl(), "/api/v1/library", { method: "POST", cookie: a.cookie, json: { pamphletId } });

    const listB = await api<LibraryList>(baseUrl(), "/api/v1/library", { cookie: b.cookie });
    expect(listB.data.items).toHaveLength(0);
  });
});

describe("Bookmark API (PL-05)", () => {
  test("a bookmark is independent of library membership", async () => {
    const { cookie } = await registerUser(baseUrl());
    const pamphletId = await createPamphlet(baseUrl(), cookie);

    // Bookmark only: no library entry appears.
    expect((await api(baseUrl(), "/api/v1/bookmarks", { method: "POST", cookie, json: { pamphletId } })).status).toBe(201);
    const bookmarks = await api<BookmarkList>(baseUrl(), "/api/v1/bookmarks", { cookie });
    expect(bookmarks.data.items).toHaveLength(1);
    expect(bookmarks.data.items[0].versionNumber).toBe(1);
    expect((await api<LibraryList>(baseUrl(), "/api/v1/library", { cookie })).data.items).toHaveLength(0);

    // Library only afterwards: both coexist, the list flags the bookmark.
    await api(baseUrl(), "/api/v1/library", { method: "POST", cookie, json: { pamphletId } });
    const library = await api<LibraryList>(baseUrl(), "/api/v1/library", { cookie });
    expect(library.data.items[0].bookmarked).toBe(true);

    // Removing the library entry keeps the bookmark.
    await api(baseUrl(), `/api/v1/library/${pamphletId}`, { method: "DELETE", cookie });
    expect((await api<BookmarkList>(baseUrl(), "/api/v1/bookmarks", { cookie })).data.items).toHaveLength(1);

    // Removing the bookmark is idempotent.
    expect((await api(baseUrl(), `/api/v1/bookmarks/${pamphletId}`, { method: "DELETE", cookie })).status).toBe(200);
    const empty = await api<BookmarkList>(baseUrl(), "/api/v1/bookmarks", { cookie });
    expect(empty.data.items).toHaveLength(0);
  });

  test("bookmarks are per user and hidden pamphlets cannot be bookmarked by strangers", async () => {
    const author = await registerUser(baseUrl());
    const stranger = await registerUser(baseUrl());
    const pamphletId = await createPamphlet(baseUrl(), author.cookie);
    await api(baseUrl(), "/api/v1/bookmarks", { method: "POST", cookie: author.cookie, json: { pamphletId } });

    expect((await api<BookmarkList>(baseUrl(), "/api/v1/bookmarks", { cookie: stranger.cookie })).data.items).toHaveLength(0);

    await hideAsAdmin(pamphletId, true);
    const r = await api(baseUrl(), "/api/v1/bookmarks", { method: "POST", cookie: stranger.cookie, json: { pamphletId } });
    expect(r.status).toBe(404);

    await hideAsAdmin(pamphletId, false); // shared database: restore the seed state
  });
});
