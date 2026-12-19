// Integration tests — PL-13: approving a version notifies the bookmarkers of
// that pamphlet (owner decision 2026-12-17) and nobody else.
import { describe, test, expect } from "vitest";
import fs from "node:fs";
import { api, createPamphlet, registerUser } from "../helpers/server";

const baseUrl = () => fs.readFileSync("/tmp/oeg-test-url.txt", "utf8").trim();

const VERSION_TYPE = "PAMPHLET_VERSION_PUBLISHED";

async function notifications(cookie: string, pamphletId: string) {
  const r = await api<{ items: Array<{ type: string; relatedId: string | null }> }>(
    baseUrl(),
    "/api/v1/notifications",
    { cookie }
  );
  expect(r.status).toBe(200);
  return r.data.items.filter((n) => n.type === VERSION_TYPE && n.relatedId === pamphletId);
}

const longContent = (marker: string) => `${marker}\n\n${"محتوای نسخه برای آزمون اعلان. ".repeat(4)}`;

describe("Version-change notifications (PL-13)", () => {
  test("publishing a version notifies bookmarkers only, never the author", async () => {
    const author = await registerUser(baseUrl());
    const bookmarker = await registerUser(baseUrl());
    const stranger = await registerUser(baseUrl());
    const pamphletId = await createPamphlet(baseUrl(), author.cookie);

    for (const cookie of [bookmarker.cookie, author.cookie]) {
      const r = await api(baseUrl(), "/api/v1/bookmarks", { method: "POST", cookie, json: { pamphletId } });
      expect(r.status).toBe(201);
    }

    const publish = await api(baseUrl(), `/api/v1/pamphlets/${pamphletId}/versions`, {
      method: "POST",
      cookie: author.cookie,
      json: { content: longContent("نسخهٔ دوم"), changeSummary: "نسخهٔ دوم" },
    });
    expect(publish.status).toBe(201);

    expect(await notifications(bookmarker.cookie, pamphletId)).toHaveLength(1);
    // A user without a bookmark gets nothing.
    expect(await notifications(stranger.cookie, pamphletId)).toHaveLength(0);
    // The author bookmarked their own pamphlet: no self-notification.
    expect(await notifications(author.cookie, pamphletId)).toHaveLength(0);
  });

  test("removing the bookmark stops future version notifications", async () => {
    const author = await registerUser(baseUrl());
    const reader = await registerUser(baseUrl());
    const pamphletId = await createPamphlet(baseUrl(), author.cookie);

    await api(baseUrl(), "/api/v1/bookmarks", { method: "POST", cookie: reader.cookie, json: { pamphletId } });
    await api(baseUrl(), `/api/v1/bookmarks/${pamphletId}`, { method: "DELETE", cookie: reader.cookie });

    const publish = await api(baseUrl(), `/api/v1/pamphlets/${pamphletId}/versions`, {
      method: "POST",
      cookie: author.cookie,
      json: { content: longContent("نسخهٔ دوم"), changeSummary: "نسخهٔ دوم" },
    });
    expect(publish.status).toBe(201);
    expect(await notifications(reader.cookie, pamphletId)).toHaveLength(0);
  });

  test("every bookmarker gets exactly one notification, batched in one publish", async () => {
    const author = await registerUser(baseUrl());
    const pamphletId = await createPamphlet(baseUrl(), author.cookie);
    const bookmarkers = [await registerUser(baseUrl()), await registerUser(baseUrl()), await registerUser(baseUrl())];

    // One author self-bookmark: it must be dropped from the batch, not counted.
    for (const user of [...bookmarkers, author]) {
      const r = await api(baseUrl(), "/api/v1/bookmarks", { method: "POST", cookie: user.cookie, json: { pamphletId } });
      expect(r.status).toBe(201);
    }

    const publish = await api(baseUrl(), `/api/v1/pamphlets/${pamphletId}/versions`, {
      method: "POST",
      cookie: author.cookie,
      json: { content: longContent("نسخهٔ سوم"), changeSummary: "نسخهٔ سوم" },
    });
    expect(publish.status).toBe(201);

    for (const user of bookmarkers) {
      expect(await notifications(user.cookie, pamphletId)).toHaveLength(1);
    }
    expect(await notifications(author.cookie, pamphletId)).toHaveLength(0);
  });
});
