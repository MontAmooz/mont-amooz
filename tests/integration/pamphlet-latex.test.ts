// Integration tests — LaTeX pamphlet format (P93.7): acceptance/validation,
// PDF export via XeLaTeX, PDF-only export target, versions.
import { describe, test, expect } from "vitest";
import fs from "node:fs";
import { api, registerUser } from "../helpers/server";
import { hasXeLatexTool } from "../../src/lib/server/pamphlet-engine";

const baseUrl = () => fs.readFileSync("/tmp/oeg-test-url.txt", "utf8").trim();

const LATEX_PERSIAN = String.raw`\documentclass{article}
\begin{document}
جزوهٔ آزمایشی LaTeX با متن کافی برای ذخیره و نمایش.
\end{document}`;

const LATEX_COMPILABLE = String.raw`\documentclass{article}
\begin{document}
Hello Latin pamphlet.
\end{document}`;

async function createLatexPamphlet(cookie: string, content = LATEX_PERSIAN) {
  return api<{ id: string; error?: string }>(baseUrl(), "/api/v1/pamphlets", {
    method: "POST",
    cookie,
    json: {
      title: `جزوهٔ LaTeX ${Date.now()}-${Math.random().toString(36).slice(2)}`,
      grade: "دهم",
      subject: "ریاضی",
      teachingMethod: "مفهومی",
      difficulty: "متوسط",
      format: "latex",
      content,
    },
  });
}

describe("LaTeX pamphlets — acceptance (P93.7)", () => {
  test("complete LaTeX document is accepted and detail has no renderedHtml", async () => {
    const author = await registerUser(baseUrl());
    const created = await createLatexPamphlet(author.cookie);
    expect(created.status).toBe(201);
    const detail = await api<{ format: string; content: string; renderedHtml: string | null }>(
      baseUrl(),
      `/api/v1/pamphlets/${created.data.id}`,
      { cookie: author.cookie }
    );
    expect(detail.status).toBe(200);
    expect(detail.data.format).toBe("latex");
    expect(detail.data.content).toContain("جزوهٔ آزمایشی LaTeX");
    expect(detail.data.renderedHtml).toBeNull();
  });

  test("fragment without document environment and dangerous macros are rejected with Persian errors", async () => {
    const author = await registerUser(baseUrl());
    const fragment = await createLatexPamphlet(
      author.cookie,
      String.raw`\section{درس} متن کافی برای عبور از حداقل طول محتوا در این تست`
    );
    expect(fragment.status).toBe(400);
    expect(fragment.data.error).toContain("سند کامل");

    for (const bad of [String.raw`\input{/etc/passwd}`, String.raw`\write18{id}`, String.raw`\openin1=x`]) {
      const doc = `\\documentclass{article}\n\\begin{document}\n${bad}\n\\end{document}`;
      const res = await createLatexPamphlet(author.cookie, doc);
      expect(res.status, bad).toBe(400);
      expect(res.data.error).toContain("مجاز نیست");
    }
  });

  test("new LaTeX version is validated too", async () => {
    const author = await registerUser(baseUrl());
    const created = await createLatexPamphlet(author.cookie);
    expect(created.status).toBe(201);
    const bad = await api<{ error?: string }>(
      baseUrl(),
      `/api/v1/pamphlets/${created.data.id}/versions`,
      { method: "POST", cookie: author.cookie, json: { content: String.raw`\input{x}`, format: "latex" } }
    );
    expect(bad.status).toBe(400);
    const good = await api(baseUrl(), `/api/v1/pamphlets/${created.data.id}/versions`, {
      method: "POST",
      cookie: author.cookie,
      json: { content: LATEX_COMPILABLE, format: "latex" },
    });
    expect(good.status).toBe(201);
  });
});

describe("LaTeX pamphlets — export (P93.7)", () => {
  test("HTML export is rejected with a Persian message", async () => {
    const author = await registerUser(baseUrl());
    const created = await createLatexPamphlet(author.cookie);
    expect(created.status).toBe(201);
    const res = await fetch(`${baseUrl()}/api/v1/pamphlets/${created.data.id}/export?target=html`);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain("خروجی HTML");
  });

  test("PDF export returns PDF bytes or 503 without XeLaTeX", async () => {
    const author = await registerUser(baseUrl());
    const created = await createLatexPamphlet(author.cookie, LATEX_COMPILABLE);
    expect(created.status).toBe(201);
    const res = await fetch(`${baseUrl()}/api/v1/pamphlets/${created.data.id}/export?target=pdf`);
    if (!hasXeLatexTool()) {
      expect(res.status).toBe(503);
      return;
    }
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toContain("attachment");
    const buf = Buffer.from(await res.arrayBuffer());
    expect(buf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  }, 60_000);

  test("a LaTeX document that fails to compile returns 400 with a Persian compile error", async () => {
    if (!hasXeLatexTool()) return;
    const author = await registerUser(baseUrl());
    const broken = String.raw`\documentclass{article}
\begin{document}
\undefinedmacro
\end{document}`;
    const created = await createLatexPamphlet(author.cookie, broken);
    expect(created.status).toBe(201);
    const res = await fetch(`${baseUrl()}/api/v1/pamphlets/${created.data.id}/export?target=pdf`);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain("خطای کامپایل LaTeX");
    expect(body.error).not.toContain("/tmp/oeg-latex-");
  }, 60_000);
});
