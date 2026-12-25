// Integration tests — pamphlet content format (ADR-0023, P93.4)
import { describe, test, expect } from "vitest";
import fs from "node:fs";
import { api, createPamphlet, registerUser } from "../helpers/server";

const baseUrl = () => fs.readFileSync("/tmp/oeg-test-url.txt", "utf8").trim();
const LONG_CONTENT =
  "این یک محتوای آزمایشی با طول کافی است — بیش از سی نویسه برای اعتبارسنجی قالب.\n";

async function makePamphlet(cookie: string, format?: string, title = "جزوهٔ قالب‌دار") {
  const r = await api<{ id: string; error?: string }>(baseUrl(), "/api/v1/pamphlets", {
    method: "POST",
    cookie,
    json: {
      title,
      grade: "دهم",
      subject: "ریاضی",
      teachingMethod: "مفهومی",
      difficulty: "متوسط",
      content:
        format === "latex"
          ? `\\documentclass{article}\n\\begin{document}\n${LONG_CONTENT}\n\\end{document}`
          : LONG_CONTENT,
      ...(format ? { format } : {}),
    },
  });
  return r;
}

describe("Pamphlet format — create + read", () => {
  test("omitted format defaults to markdown", async () => {
    const { cookie } = await registerUser(baseUrl());
    const created = await makePamphlet(cookie, undefined, "جزوهٔ پیش‌فرض");
    expect(created.status).toBe(201);
    const detail = await api<{ format: string; versions: Array<{ format: string }> }>(
      baseUrl(),
      `/api/v1/pamphlets/${created.data.id}`,
      { cookie }
    );
    expect(detail.status).toBe(200);
    expect(detail.data.format).toBe("markdown");
    expect(detail.data.versions[0].format).toBe("markdown");
  });

  test("explicit format is stored on the version and returned by detail + versions list", async () => {
    const { cookie } = await registerUser(baseUrl());
    for (const format of ["latex", "typst", "html"]) {
      const created = await makePamphlet(cookie, format, `جزوهٔ ${format}`);
      expect(created.status).toBe(201);
      const detail = await api<{ format: string; versions: Array<{ format: string }> }>(
        baseUrl(),
        `/api/v1/pamphlets/${created.data.id}`,
        { cookie }
      );
      expect(detail.data.format).toBe(format);
      expect(detail.data.versions[0].format).toBe(format);
      const versions = await api<{ versions: Array<{ format: string }> }>(
        baseUrl(),
        `/api/v1/pamphlets/${created.data.id}/versions`,
        { cookie }
      );
      expect(versions.status).toBe(200);
      expect(versions.data.versions[0].format).toBe(format);
    }
  });

  test("invalid format → 400 with the Persian error", async () => {
    const { cookie } = await registerUser(baseUrl());
    const r = await makePamphlet(cookie, "docx", "جزوهٔ قالب بد");
    expect(r.status).toBe(400);
    expect(r.data.error).toBe("قالب جزوهٔ انتخاب‌شده معتبر نیست");
  });

  test("content over the engine cap → 400", async () => {
    const { cookie } = await registerUser(baseUrl());
    const r = await api<{ error: string }>(baseUrl(), "/api/v1/pamphlets", {
      method: "POST",
      cookie,
      json: {
        title: "جزوهٔ خیلی بلند",
        grade: "دهم",
        subject: "ریاضی",
        teachingMethod: "مفهومی",
        difficulty: "متوسط",
        content: "x".repeat(200_001),
      },
    });
    expect(r.status).toBe(400);
    expect(r.data.error).toContain("حداکثر");
  });
});

describe("Pamphlet format — versions, fork and merge requests", () => {
  test("new version keeps latest format by default and may switch format explicitly", async () => {
    const { cookie } = await registerUser(baseUrl());
    const created = await makePamphlet(cookie, "typst", "جزوهٔ تغییر قالب");
    const id = created.data.id;

    const keep = await api<{ versionNumber: number }>(
      baseUrl(),
      `/api/v1/pamphlets/${id}/versions`,
      { method: "POST", cookie, json: { content: LONG_CONTENT } }
    );
    expect(keep.status).toBe(201);

    const change = await api<{ versionNumber: number }>(
      baseUrl(),
      `/api/v1/pamphlets/${id}/versions`,
      { method: "POST", cookie, json: { content: `<article>${LONG_CONTENT}</article>`, format: "html" } }
    );
    expect(change.status).toBe(201);

    const versions = await api<{ versions: Array<{ versionNumber: number; format: string }> }>(
      baseUrl(),
      `/api/v1/pamphlets/${id}/versions`,
      { cookie }
    );
    const byNumber = new Map(versions.data.versions.map((v) => [v.versionNumber, v.format]));
    expect(byNumber.get(1)).toBe("typst");
    expect(byNumber.get(2)).toBe("typst");
    expect(byNumber.get(3)).toBe("html");

    const bad = await api<{ error: string }>(baseUrl(), `/api/v1/pamphlets/${id}/versions`, {
      method: "POST",
      cookie,
      json: { content: LONG_CONTENT, format: "nope" },
    });
    expect(bad.status).toBe(400);
    expect(bad.data.error).toBe("قالب جزوهٔ انتخاب‌شده معتبر نیست");
  });

  test("fork copies the source format", async () => {
    const author = await registerUser(baseUrl());
    const forker = await registerUser(baseUrl());
    const target = await makePamphlet(author.cookie, "html", "جزوهٔ HTML برای فورک");
    const fork = await api<{ id: string }>(
      baseUrl(),
      `/api/v1/pamphlets/${target.data.id}/fork`,
      { method: "POST", cookie: forker.cookie }
    );
    expect(fork.status).toBe(201);
    const detail = await api<{ format: string }>(
      baseUrl(),
      `/api/v1/pamphlets/${fork.data.id}`,
      { cookie: forker.cookie }
    );
    expect(detail.data.format).toBe("html");
  });

  test("MR approval with a different format → 400 Persian error", async () => {
    const author = await registerUser(baseUrl());
    const forker = await registerUser(baseUrl());
    const target = await makePamphlet(author.cookie, "html", "جزوهٔ مقصد هم‌قالب");
    const fork = await api<{ id: string }>(
      baseUrl(),
      `/api/v1/pamphlets/${target.data.id}/fork`,
      { method: "POST", cookie: forker.cookie }
    );
    expect(fork.status).toBe(201);

    // The fork owner switches their version to markdown, then proposes a merge.
    const changed = await api<{ versionNumber: number }>(
      baseUrl(),
      `/api/v1/pamphlets/${fork.data.id}/versions`,
      { method: "POST", cookie: forker.cookie, json: { content: LONG_CONTENT, format: "markdown" } }
    );
    expect(changed.status).toBe(201);

    const mr = await api<{ id: string }>(baseUrl(), "/api/v1/merge-requests", {
      method: "POST",
      cookie: forker.cookie,
      json: { sourceId: fork.data.id, targetId: target.data.id, title: "پیشنهاد ادغام بین‌قالبی" },
    });
    expect(mr.status).toBe(201);

    const review = await api<{ error: string }>(
      baseUrl(),
      `/api/v1/merge-requests/${mr.data.id}/review`,
      { method: "POST", cookie: author.cookie, json: { action: "approve" } }
    );
    expect(review.status).toBe(400);
    expect(review.data.error).toBe(
      "تغییر قالب در درخواست ادغام پشتیبانی نمی‌شود؛ نسخهٔ جدید را با همان قالب ثبت کنید یا مستقیم ویرایش کنید"
    );
  });
});

// Keep the shared helper referenced for parity with sibling integration suites.
void createPamphlet;
