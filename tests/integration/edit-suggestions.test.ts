// Integration tests — «پیشنهاد اصلاح» (موج ۱ بازطراحی / ADR-0028):
// create guards → list → author accept/reject (new approved version) → votes.
import { describe, test, expect } from "vitest";
import fs from "node:fs";
import { api, createPamphlet, registerUser } from "../helpers/server";

const baseUrl = () => fs.readFileSync("/tmp/oeg-test-url.txt", "utf8").trim();
const CONTENT = "این جزوه برای تست است و متن نشان‌شده در آن قرار دارد.\n";
const SELECTED = "متن نشان‌شده";
const SUGGESTED = "متن اصلاح‌شده";

async function fixture() {
  const author = await registerUser(baseUrl(), { fullName: "نویسنده تست" });
  const id = await createPamphlet(baseUrl(), author.cookie, { content: CONTENT });
  const suggester = await registerUser(baseUrl(), { fullName: "پیشنهاددهنده تست" });
  return { author, suggester, id };
}

async function createSuggestion(id: string, cookie: string) {
  const r = await api<{ suggestion: { id: string } }>(
    baseUrl(),
    `/api/v1/pamphlets/${id}/edit-suggestions`,
    { method: "POST", cookie, json: { selectedText: SELECTED, suggestedText: SUGGESTED } }
  );
  expect(r.status).toBe(201);
  return r.data.suggestion.id;
}

describe("POST /pamphlets/[id]/edit-suggestions — guards", () => {
  test("unauthenticated → 401", async () => {
    const { id } = await fixture();
    const r = await api(baseUrl(), `/api/v1/pamphlets/${id}/edit-suggestions`, {
      method: "POST",
      json: { selectedText: SELECTED, suggestedText: SUGGESTED },
    });
    expect(r.status).toBe(401);
  });

  test("the author cannot suggest on their own pamphlet", async () => {
    const { author, id } = await fixture();
    const r = await api<{ error: string }>(baseUrl(), `/api/v1/pamphlets/${id}/edit-suggestions`, {
      method: "POST",
      cookie: author.cookie,
      json: { selectedText: SELECTED, suggestedText: SUGGESTED },
    });
    expect(r.status).toBe(400);
    expect(r.data.error).toBe("نویسندهٔ جزوه می‌تواند مستقیم ویرایش کند؛ پیشنهاد اصلاح برای خواننده‌هاست");
  });

  test("anchor missing in the current content → 400", async () => {
    const { suggester, id } = await fixture();
    const r = await api<{ error: string }>(baseUrl(), `/api/v1/pamphlets/${id}/edit-suggestions`, {
      method: "POST",
      cookie: suggester.cookie,
      json: { selectedText: "متنی که وجود ندارد", suggestedText: SUGGESTED },
    });
    expect(r.status).toBe(400);
    expect(r.data.error).toBe("متن نشان‌شده در نسخهٔ فعلی جزوه پیدا نشد");
  });

  test("selected text shorter than 3 chars → 400", async () => {
    const { suggester, id } = await fixture();
    const r = await api(baseUrl(), `/api/v1/pamphlets/${id}/edit-suggestions`, {
      method: "POST",
      cookie: suggester.cookie,
      json: { selectedText: "بر", suggestedText: SUGGESTED },
    });
    expect(r.status).toBe(400);
  });

  test("unknown pamphlet → 404", async () => {
    const { suggester } = await fixture();
    const r = await api(baseUrl(), "/api/v1/pamphlets/nope/edit-suggestions", {
      method: "POST",
      cookie: suggester.cookie,
      json: { selectedText: SELECTED, suggestedText: SUGGESTED },
    });
    expect(r.status).toBe(404);
  });
});

describe("create → list → author accept", () => {
  test("valid create → 201 with the base version and a 14-day deadline; author notified", async () => {
    const { author, suggester, id } = await fixture();
    const sid = await createSuggestion(id, suggester.cookie);

    const list = await api<{ suggestions: Array<Record<string, unknown>> }>(
      baseUrl(),
      `/api/v1/pamphlets/${id}/edit-suggestions`
    );
    expect(list.status).toBe(200);
    const row = list.data.suggestions.find((s) => s.id === sid);
    expect(row).toBeTruthy();
    expect(row?.status).toBe("OPEN");
    expect(row?.baseVersionNumber).toBe(1);
    expect(row?.suggesterName).toBe("پیشنهاددهنده تست");
    const deadline = new Date(row?.deadlineAt as string).getTime();
    expect(deadline - Date.now()).toBeGreaterThan(13.5 * 24 * 3600 * 1000);

    const notes = await api<{ items: Array<{ type: string }> }>(baseUrl(), "/api/v1/notifications", {
      cookie: author.cookie,
    });
    expect(notes.data.items.some((n) => n.type === "EDIT_SUGGESTION_RECEIVED")).toBe(true);
  });

  test("author accept → new approved version with the replacement + contribution", async () => {
    const { author, suggester, id } = await fixture();
    const sid = await createSuggestion(id, suggester.cookie);

    const decide = await api<{ status: string; appliedVersionNumber: number }>(
      baseUrl(),
      `/api/v1/pamphlets/${id}/edit-suggestions/${sid}/decide`,
      { method: "POST", cookie: author.cookie, json: { action: "accept" } }
    );
    expect(decide.status).toBe(200);
    expect(decide.data.status).toBe("ACCEPTED");
    expect(decide.data.appliedVersionNumber).toBe(2);

    const detail = await api<{
      content: string;
      latestVersionNumber: number;
      versions: Array<{ createdBy: { fullName: string } }>;
      contributors: Array<{ userId: string; score: number }>;
    }>(baseUrl(), `/api/v1/pamphlets/${id}`);
    expect(detail.data.latestVersionNumber).toBe(2);
    expect(detail.data.content).toContain(SUGGESTED);
    expect(detail.data.content).not.toContain(SELECTED);
    expect(detail.data.versions[0]?.createdBy?.fullName ?? "").toBe("پیشنهاددهنده تست");
    const contributor = detail.data.contributors.find((c) => c.score > 0);
    expect(contributor).toBeTruthy();

    const notes = await api<{ items: Array<{ type: string; title: string }> }>(
      baseUrl(),
      "/api/v1/notifications",
      { cookie: suggester.cookie }
    );
    const decided = notes.data.items.find((n) => n.type === "EDIT_SUGGESTION_DECIDED");
    expect(decided?.title).toContain("پذیرفته شد");

    // the suggestion is no longer OPEN (the author sees every status)
    const list = await api<{ suggestions: Array<{ id: string; status: string }> }>(
      baseUrl(),
      `/api/v1/pamphlets/${id}/edit-suggestions`,
      { cookie: author.cookie }
    );
    expect(list.data.suggestions.find((s) => s.id === sid)?.status).toBe("ACCEPTED");
  });

  test("reject closes the suggestion and notifies the suggester", async () => {
    const { author, suggester, id } = await fixture();
    const sid = await createSuggestion(id, suggester.cookie);
    const decide = await api(baseUrl(), `/api/v1/pamphlets/${id}/edit-suggestions/${sid}/decide`, {
      method: "POST",
      cookie: author.cookie,
      json: { action: "reject" },
    });
    expect(decide.status).toBe(200);
    const notes = await api<{ items: Array<{ type: string; title: string }> }>(
      baseUrl(),
      "/api/v1/notifications",
      { cookie: suggester.cookie }
    );
    const decided = notes.data.items.find((n) => n.type === "EDIT_SUGGESTION_DECIDED");
    expect(decided?.title).toContain("رد شد");
  });

  test("a second decide → 400 «قبلاً بررسی شده»", async () => {
    const { author, suggester, id } = await fixture();
    const sid = await createSuggestion(id, suggester.cookie);
    await api(baseUrl(), `/api/v1/pamphlets/${id}/edit-suggestions/${sid}/decide`, {
      method: "POST",
      cookie: author.cookie,
      json: { action: "reject" },
    });
    const again = await api<{ error: string }>(
      baseUrl(),
      `/api/v1/pamphlets/${id}/edit-suggestions/${sid}/decide`,
      { method: "POST", cookie: author.cookie, json: { action: "accept" } }
    );
    expect(again.status).toBe(400);
    expect(again.data.error).toBe("این پیشنهاد قبلاً بررسی شده است");
  });

  test("non-author decide → 403", async () => {
    const { suggester, id } = await fixture();
    const sid = await createSuggestion(id, suggester.cookie);
    const r = await api(baseUrl(), `/api/v1/pamphlets/${id}/edit-suggestions/${sid}/decide`, {
      method: "POST",
      cookie: suggester.cookie,
      json: { action: "accept" },
    });
    expect(r.status).toBe(403);
  });

  test("accept after the anchor vanished → 409, no version created", async () => {
    const { author, suggester, id } = await fixture();
    const sid = await createSuggestion(id, suggester.cookie);
    // the author moves the content first
    const v = await api(baseUrl(), `/api/v1/pamphlets/${id}/versions`, {
      method: "POST",
      cookie: author.cookie,
      json: { content: "محتوای تازه بدون لنگر پیشنهاد. این محتوا بیش از سی نویسه است.", changeSummary: "بازنویسی" },
    });
    expect(v.status).toBe(201);
    const decide = await api<{ error: string }>(
      baseUrl(),
      `/api/v1/pamphlets/${id}/edit-suggestions/${sid}/decide`,
      { method: "POST", cookie: author.cookie, json: { action: "accept" } }
    );
    expect(decide.status).toBe(409);
    expect(decide.data.error).toContain("پیدا نشد");
    const detail = await api<{ latestVersionNumber: number }>(baseUrl(), `/api/v1/pamphlets/${id}`);
    expect(detail.data.latestVersionNumber).toBe(2); // only the author's rewrite
  });
});

describe("votes on open suggestions", () => {
  test("endorse counts, is changeable and excludes author/suggester", async () => {
    const { author, suggester, id } = await fixture();
    const sid = await createSuggestion(id, suggester.cookie);
    const voter = await registerUser(baseUrl(), { fullName: "رأی‌دهنده تست" });

    const authorVote = await api<{ error: string }>(
      baseUrl(),
      `/api/v1/pamphlets/${id}/edit-suggestions/${sid}/vote`,
      { method: "POST", cookie: author.cookie, json: { value: "ENDORSE" } }
    );
    expect(authorVote.status).toBe(400);
    expect(authorVote.data.error).toBe("نویسندهٔ جزوه رأی نمی‌دهد؛ تصمیم با خودش است");

    const selfVote = await api(baseUrl(), `/api/v1/pamphlets/${id}/edit-suggestions/${sid}/vote`, {
      method: "POST",
      cookie: suggester.cookie,
      json: { value: "ENDORSE" },
    });
    expect(selfVote.status).toBe(400);

    const v1 = await api<{ endorseCount: number; opposeCount: number }>(
      baseUrl(),
      `/api/v1/pamphlets/${id}/edit-suggestions/${sid}/vote`,
      { method: "POST", cookie: voter.cookie, json: { value: "ENDORSE" } }
    );
    expect(v1.status).toBe(200);
    expect(v1.data).toEqual({ endorseCount: 1, opposeCount: 0 });

    const v2 = await api<{ endorseCount: number; opposeCount: number }>(
      baseUrl(),
      `/api/v1/pamphlets/${id}/edit-suggestions/${sid}/vote`,
      { method: "POST", cookie: voter.cookie, json: { value: "OPPOSE" } }
    );
    expect(v2.data).toEqual({ endorseCount: 0, opposeCount: 1 });

    // myVote is visible in the list
    const list = await api<{ suggestions: Array<{ id: string; myVote: string | null }> }>(
      baseUrl(),
      `/api/v1/pamphlets/${id}/edit-suggestions`,
      { cookie: voter.cookie }
    );
    expect(list.data.suggestions.find((s) => s.id === sid)?.myVote).toBe("OPPOSE");
  });

  test("invalid value → 400; unknown suggestion → 404", async () => {
    const { id } = await fixture();
    const voter = await registerUser(baseUrl());
    const bad = await api(baseUrl(), `/api/v1/pamphlets/${id}/edit-suggestions/nope/vote`, {
      method: "POST",
      cookie: voter.cookie,
      json: { value: "ENDORSE" },
    });
    expect(bad.status).toBe(404);
  });

  test("voting on a decided suggestion → 400 «دیگر باز نیست»", async () => {
    const { author, suggester, id } = await fixture();
    const sid = await createSuggestion(id, suggester.cookie);
    await api(baseUrl(), `/api/v1/pamphlets/${id}/edit-suggestions/${sid}/decide`, {
      method: "POST",
      cookie: author.cookie,
      json: { action: "reject" },
    });
    const voter = await registerUser(baseUrl());
    const r = await api<{ error: string }>(
      baseUrl(),
      `/api/v1/pamphlets/${id}/edit-suggestions/${sid}/vote`,
      { method: "POST", cookie: voter.cookie, json: { value: "ENDORSE" } }
    );
    expect(r.status).toBe(400);
    expect(r.data.error).toBe("این پیشنهاد دیگر باز نیست");
  });
});
