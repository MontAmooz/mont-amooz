// Integration tests — GET /api/v1/pamphlets/[id]/export (P93.5)
import { describe, test, expect } from "vitest";
import fs from "node:fs";
import { api, createPamphlet, loginAs, registerUser, DEMO_USERS } from "../helpers/server";
import { hasPdfExportTool, hasTypstTool } from "../../src/lib/server/pamphlet-engine";

const baseUrl = () => fs.readFileSync("/tmp/oeg-test-url.txt", "utf8").trim();
const LONG_CONTENT =
  "# عنوان جزوه\n\nمتن آزمایشی برای ساخت خروجی که بیش از سی نویسه دارد.\n\n- مورد اول\n- مورد دوم";

async function make(cookie: string, overrides: { content?: string; title?: string; format?: string } = {}) {
  const r = await api<{ id: string; error?: string }>(baseUrl(), "/api/v1/pamphlets", {
    method: "POST",
    cookie,
    json: {
      title: overrides.title ?? `جزوهٔ خروجی ${Date.now()}-${Math.random().toString(36).slice(2)}`,
      grade: "دهم",
      subject: "ریاضی",
      teachingMethod: "مفهومی",
      difficulty: "متوسط",
      content: overrides.content ?? LONG_CONTENT,
      ...(overrides.format ? { format: overrides.format } : {}),
    },
  });
  expect(r.status).toBe(201);
  return r.data.id;
}

describe("GET /api/v1/pamphlets/[id]/export — HTML (P93.5)", () => {
  test("public Markdown pamphlet → 200 standalone safe HTML attachment", async () => {
    const author = await registerUser(baseUrl());
    const id = await make(author.cookie, {
      content: `${LONG_CONTENT}\n\n<script>alert(1)</script>\n\n[بد](javascript:alert(2))`,
    });
    const res = await fetch(`${baseUrl()}/api/v1/pamphlets/${id}/export?target=html`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(res.headers.get("content-disposition")).toContain("attachment");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    const html = await res.text();
    expect(html).toContain("<!doctype html>");
    expect(html).toContain('dir="rtl"');
    expect(html).toContain("<h1>عنوان جزوه</h1>");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("javascript:");
  });

  test("format=html alias works and invalid target → 400", async () => {
    const author = await registerUser(baseUrl());
    const id = await make(author.cookie);
    const ok = await fetch(`${baseUrl()}/api/v1/pamphlets/${id}/export?format=html`);
    expect(ok.status).toBe(200);

    const bad = await api<{ error: string }>(baseUrl(), `/api/v1/pamphlets/${id}/export?target=docx`);
    expect(bad.status).toBe(400);
    expect(bad.data.error).toBe("نوع خروجی انتخاب‌شده معتبر نیست");
  });

  test("unknown pamphlet → 404", async () => {
    const r = await api<{ error: string }>(baseUrl(), "/api/v1/pamphlets/nope/export?target=html");
    expect(r.status).toBe(404);
    expect(r.data.error).toBe("جزوه پیدا نشد");
  });

  test("hidden pamphlet → 404 for stranger, 200 for author", async () => {
    const author = await registerUser(baseUrl());
    const id = await make(author.cookie);
    const admin = await loginAs(baseUrl(), DEMO_USERS.founder.email, DEMO_USERS.founder.password);
    const hide = await api(baseUrl(), `/api/v1/admin/pamphlets/${id}/hide`, {
      method: "PATCH",
      cookie: admin,
      json: { hidden: true },
    });
    expect(hide.status).toBe(200);

    const stranger = await fetch(`${baseUrl()}/api/v1/pamphlets/${id}/export?target=html`);
    expect(stranger.status).toBe(404);
    const owner = await fetch(`${baseUrl()}/api/v1/pamphlets/${id}/export?target=html`, {
      headers: { Cookie: author.cookie },
    });
    expect(owner.status).toBe(200);
  });

  test("Typst export → 503 Persian message when typst is missing, or PDF when installed", async () => {
    const author = await registerUser(baseUrl());
    const id = await make(author.cookie, { format: "typst" });
    if (!hasTypstTool()) {
      const r = await api<{ error: string }>(baseUrl(), `/api/v1/pamphlets/${id}/export?target=pdf`, {
        cookie: author.cookie,
      });
      expect(r.status).toBe(503);
      expect(r.data.error).toBe("موتور ساخت فایل این قالب روی سرور فعال نیست");
      return;
    }
    const res = await fetch(`${baseUrl()}/api/v1/pamphlets/${id}/export?target=pdf`, {
      headers: { Cookie: author.cookie },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
  }, 60_000);
});

describe("GET /api/v1/pamphlets/[id]/export — PDF (P93.5)", () => {
  test("Markdown pamphlet → application/pdf, or 503 when no Chromium is installed", async () => {
    const author = await registerUser(baseUrl());
    const id = await make(author.cookie);
    const res = await fetch(`${baseUrl()}/api/v1/pamphlets/${id}/export?target=pdf`, {
      headers: { Cookie: author.cookie },
    });
    if (!hasPdfExportTool()) {
      expect(res.status).toBe(503);
      const data = (await res.json()) as { error: string };
      expect(data.error).toBe("موتور ساخت فایل این قالب روی سرور فعال نیست");
      return;
    }
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toContain("attachment");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const buf = Buffer.from(await res.arrayBuffer());
    expect(buf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(buf.length).toBeGreaterThan(1000);
  }, 60_000);

  test("default target (no query) is pdf", async () => {
    const author = await registerUser(baseUrl());
    const id = await make(author.cookie);
    const res = await fetch(`${baseUrl()}/api/v1/pamphlets/${id}/export`, {
      headers: { Cookie: author.cookie },
    });
    if (!hasPdfExportTool()) {
      expect(res.status).toBe(503);
      return;
    }
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
  }, 60_000);
});
