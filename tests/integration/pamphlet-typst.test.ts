// Integration tests — Typst pamphlet format (P93.8): acceptance/validation,
// PDF export via typst, PDF-only export target, versions.
import { describe, test, expect } from "vitest";
import fs from "node:fs";
import { api, registerUser } from "../helpers/server";
import { hasTypstTool } from "../../src/lib/server/pamphlet-engine";

const baseUrl = () => fs.readFileSync("/tmp/oeg-test-url.txt", "utf8").trim();

const TYPST_PERSIAN = `#set text(font: "Vazirmatn RD")
= عنوان

متن آزمایشی Typst فارسی.`;

const TYPST_COMPILABLE = "= عنوان\n\nمتن آزمایشی Typst کافی برای یک جزوهٔ آزمایشی.";

async function createTypstPamphlet(cookie: string, content = TYPST_PERSIAN) {
  return api<{ id: string; error?: string }>(baseUrl(), "/api/v1/pamphlets", {
    method: "POST",
    cookie,
    json: {
      title: `ژاله Typst ${Date.now()}-${Math.random().toString(36).slice(2)}`,
      grade: "دهم",
      subject: "ریاضی",
      teachingMethod: "مفهومی",
      difficulty: "متوسط",
      format: "typst",
      content,
    },
  });
}

describe("Typst pamphlets — acceptance (P93.8)", () => {
  test("non-empty Typst is accepted when typst is available", async () => {
    if (!hasTypstTool()) {
      // Skip: typst not installed, cannot test acceptance via API in this env
      return;
    }
    const author = await registerUser(baseUrl());
    const created = await createTypstPamphlet(author.cookie);
    expect(created.status).toBe(201);
    const detail = await api<{ format: string; content: string; renderedHtml: string | null }>(
      baseUrl(),
      `/api/v1/pamphlets/${created.data.id}`,
      { cookie: author.cookie }
    );
    expect(detail.status).toBe(200);
    expect(detail.data.format).toBe("typst");
    expect(detail.data.content).toContain("متن آزمایشی Typst");
    expect(detail.data.renderedHtml).toBeNull();
  });

  test("empty content and dangerous directives are rejected with Persian errors", async () => {
    const author = await registerUser(baseUrl());
    // The API minimum-length rule catches whitespace-only content first;
    // `validateTypst`'s own empty check is covered by the unit suite.
    const empty = await createTypstPamphlet(author.cookie, " ".repeat(35));
    expect(empty.status).toBe(400);
    expect(empty.data.error).toContain("حداقل ۳۰ نویسه");

    for (const bad of ['#read("secret.txt")', '#image("x.png")', '#include("mod.typ")']) {
      const res = await createTypstPamphlet(author.cookie, `${TYPST_COMPILABLE}\n${bad}`);
      expect(res.status, bad).toBe(400);
      expect(res.data.error).toContain("مجاز نیست");
    }
  });

  test("new Typst version is validated too", async () => {
    if (!hasTypstTool()) return;
    const author = await registerUser(baseUrl());
    const created = await createTypstPamphlet(author.cookie);
    expect(created.status).toBe(201);
    const bad = await api<{ error?: string }>(
      baseUrl(),
      `/api/v1/pamphlets/${created.data.id}/versions`,
      { method: "POST", cookie: author.cookie, json: { content: '#read("x")', format: "typst" } }
    );
    expect(bad.status).toBe(400);
    const good = await api(baseUrl(), `/api/v1/pamphlets/${created.data.id}/versions`, {
      method: "POST",
      cookie: author.cookie,
      json: { content: TYPST_COMPILABLE, format: "typst" },
    });
    expect(good.status).toBe(201);
  });
});

describe("Typst pamphlets — export (P93.8)", () => {
  test("HTML export is rejected with a Persian message", async () => {
    const author = await registerUser(baseUrl());
    const created = await createTypstPamphlet(author.cookie, TYPST_COMPILABLE);
    expect(created.status).toBe(201);
    const res = await fetch(`${baseUrl()}/api/v1/pamphlets/${created.data.id}/export?target=html`);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain("خروجی HTML");
  });

  test("PDF export returns PDF bytes or 503 without typst", async () => {
    if (!hasTypstTool()) {
      // typst not installed → expect 503
      const author = await registerUser(baseUrl());
      const created = await createTypstPamphlet(author.cookie, TYPST_COMPILABLE);
      expect(created.status).toBe(201);
      const res = await fetch(`${baseUrl()}/api/v1/pamphlets/${created.data.id}/export?target=pdf`);
      expect(res.status).toBe(503);
      return;
    }
    const author = await registerUser(baseUrl());
    const created = await createTypstPamphlet(author.cookie, TYPST_COMPILABLE);
    expect(created.status).toBe(201);
    const res = await fetch(`${baseUrl()}/api/v1/pamphlets/${created.data.id}/export?target=pdf`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toContain("attachment");
    const buf = Buffer.from(await res.arrayBuffer());
    expect(buf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  }, 60_000);

  test("a Typst document that fails to compile returns 400 with a Persian compile error", async () => {
    if (!hasTypstTool()) return;
    const author = await registerUser(baseUrl());
    const broken = "invalid syntax @@@";
    const created = await createTypstPamphlet(author.cookie, broken);
    expect(created.status).toBe(201);
    const res = await fetch(`${baseUrl()}/api/v1/pamphlets/${created.data.id}/export?target=pdf`);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain("خطای کامپایل Typst");
    expect(body.error).not.toContain("/tmp/oeg-typst-");
  }, 60_000);
});
