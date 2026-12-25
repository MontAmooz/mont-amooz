// Integration tests — HTML pamphlet format (P93.6): sanitize on write/render,
// sandboxed-display payload, HTML/PDF export.
import { describe, test, expect } from "vitest";
import fs from "node:fs";
import { api, registerUser } from "../helpers/server";
import { hasPdfExportTool } from "../../src/lib/server/pamphlet-engine";

const baseUrl = () => fs.readFileSync("/tmp/oeg-test-url.txt", "utf8").trim();

const SAFE_HTML =
  '<article dir="rtl" lang="fa"><h2>عنوان بخش</h2><p>متن کافی برای یک جزوهٔ آزمایشی HTML با بیش از سی نویسه.</p><ul><li>مورد اول</li></ul></article>';
const MALICIOUS_HTML = [
  SAFE_HTML,
  "<script>alert('xss')</script>",
  '<img src="https://example.com/a.png" alt="نمودار" onerror="alert(2)">',
  '<a href="javascript:alert(3)">بد</a>',
  '<iframe src="https://evil.example"></iframe>',
  '<form><input name="q"><button>send</button></form>',
  '<div style="color:red">استایل</div>',
  "<style>.evil{background:url(//track)}</style>",
].join("\n");

async function createHtmlPamphlet(cookie: string, content = MALICIOUS_HTML) {
  const res = await api<{ id: string; error?: string }>(baseUrl(), "/api/v1/pamphlets", {
    method: "POST",
    cookie,
    json: {
      title: `جزوهٔ HTML ${Date.now()}-${Math.random().toString(36).slice(2)}`,
      grade: "دهم",
      subject: "ریاضی",
      teachingMethod: "مفهومی",
      difficulty: "متوسط",
      format: "html",
      content,
    },
  });
  return res;
}

describe("HTML pamphlets — acceptance + render (P93.6)", () => {
  test("stored content is sanitized and detail returns a safe renderedHtml document", async () => {
    const author = await registerUser(baseUrl());
    const created = await createHtmlPamphlet(author.cookie);
    expect(created.status).toBe(201);

    const detail = await api<{
      format: string;
      content: string;
      renderedHtml: string | null;
    }>(baseUrl(), `/api/v1/pamphlets/${created.data.id}`, { cookie: author.cookie });
    expect(detail.status).toBe(200);
    expect(detail.data.format).toBe("html");
    expect(detail.data.renderedHtml).toBeTruthy();

    for (const field of [detail.data.content, detail.data.renderedHtml!]) {
      expect(field).toContain("عنوان بخش");
      expect(field).not.toContain("<script");
      expect(field).not.toContain("alert(");
      expect(field).not.toContain("onerror");
      expect(field).not.toContain("javascript:");
      expect(field).not.toContain("<iframe");
      expect(field).not.toContain("<form");
      expect(field).not.toContain("<button");
      expect(field).not.toContain("color:red");
      expect(field).not.toContain(".evil");
    }
    expect(detail.data.renderedHtml!).toContain("<!doctype html>");
    expect(detail.data.renderedHtml!).toContain('dir="rtl"');
    expect(detail.data.renderedHtml!).toContain('src="https://example.com/a.png"');
  });

  test("HTML pamphlet with only scripts is rejected as too short after sanitizing", async () => {
    const author = await registerUser(baseUrl());
    const res = await createHtmlPamphlet(author.cookie, "<script>alert(1)</script>");
    expect(res.status).toBe(400);
    expect(res.data.error).toBe("محتوای جزوه باید حداقل ۳۰ نویسه باشد");
  });

  test("new HTML version is sanitized too", async () => {
    const author = await registerUser(baseUrl());
    const created = await createHtmlPamphlet(author.cookie, SAFE_HTML);
    expect(created.status).toBe(201);
    const r = await api(baseUrl(), `/api/v1/pamphlets/${created.data.id}/versions`, {
      method: "POST",
      cookie: author.cookie,
      json: { content: MALICIOUS_HTML, format: "html" },
    });
    expect(r.status).toBe(201);
    const detail = await api<{ content: string; renderedHtml: string }>(
      baseUrl(),
      `/api/v1/pamphlets/${created.data.id}`,
      { cookie: author.cookie }
    );
    expect(detail.data.content).not.toContain("<script");
    expect(detail.data.renderedHtml).not.toContain("<script");
    expect(detail.data.renderedHtml).toContain("مورد اول");
  });

  test("detail renderedHtml is null for Markdown pamphlets", async () => {
    const author = await registerUser(baseUrl());
    const r = await api<{ id: string }>(baseUrl(), "/api/v1/pamphlets", {
      method: "POST",
      cookie: author.cookie,
      json: {
        title: "جزوهٔ مارک‌داون",
        grade: "دهم",
        subject: "ریاضی",
        teachingMethod: "مفهومی",
        difficulty: "متوسط",
        content: "# عنوان\n\nمتن آزمایشی بیش از سی نویسه برای این تست.",
      },
    });
    expect(r.status).toBe(201);
    const detail = await api<{ renderedHtml: string | null; format: string }>(
      baseUrl(),
      `/api/v1/pamphlets/${r.data.id}`
    );
    expect(detail.data.format).toBe("markdown");
    expect(detail.data.renderedHtml).toBeNull();
  });
});

describe("HTML pamphlets — export (P93.6)", () => {
  test("export HTML is a standalone sanitized document with title header", async () => {
    const author = await registerUser(baseUrl());
    const created = await createHtmlPamphlet(author.cookie);
    expect(created.status).toBe(201);
    const res = await fetch(
      `${baseUrl()}/api/v1/pamphlets/${created.data.id}/export?target=html`
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(res.headers.get("content-disposition")).toContain("attachment");
    const html = await res.text();
    expect(html).toContain("<!doctype html>");
    expect(html).toContain("oeg-export-header");
    expect(html).toContain("عنوان بخش");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("alert(");
    expect(html).not.toContain("<iframe");
    expect(html).not.toContain("javascript:");
  });

  test("export PDF for HTML pamphlet returns PDF bytes or 503 without Chromium", async () => {
    const author = await registerUser(baseUrl());
    const created = await createHtmlPamphlet(author.cookie);
    const res = await fetch(
      `${baseUrl()}/api/v1/pamphlets/${created.data.id}/export?target=pdf`
    );
    if (!hasPdfExportTool()) {
      expect(res.status).toBe(503);
      return;
    }
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    const buf = Buffer.from(await res.arrayBuffer());
    expect(buf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  }, 60_000);
});
