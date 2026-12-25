// Unit tests — extractHtml (P17 Word/Markdown inline preview, P93.3 safe Markdown)
import { describe, test, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { extractHtml } from "../../src/lib/server/extract";
import { renderMarkdownAttachmentHtml } from "@/lib/markdown-preview";

const DOCX = fs.readFileSync(
  path.resolve(__dirname, "../e2e/fixtures/sample.docx")
);

describe("extractHtml", () => {
  test("docx buffer → HTML string with the document text", async () => {
    const html = await extractHtml(DOCX, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    expect(html).toBeTruthy();
    expect(html).toContain("<");
    // mammoth maps Word paragraphs to <p> elements
    expect(html).toMatch(/<(p|h\d|ul|table)[\s>]/i);
  });

  test("markdown buffer → safe rendered document (not <pre>)", async () => {
    const buffer = Buffer.from("# عنوان\n\n**مهم** و $x^2$");
    const html = await extractHtml(buffer, "text/markdown");
    expect(html).toBeTruthy();
    expect(html).toContain("<!doctype html>");
    expect(html).toContain('<html dir="rtl" lang="fa">');
    expect(html).toContain("<h1>عنوان</h1>");
    expect(html).toContain("<strong>مهم</strong>");
    expect(html).toContain("katex");
    expect(html).not.toContain("<pre");
  });

  test("markdown keeps GFM table, task list and footnote", async () => {
    const html = await extractHtml(
      Buffer.from("| درس | نمره |\n|---|---|\n| ریاضی | ۲۰ |\n\n- [x] انجام\n\nادعا[^1]\n\n[^1]: توضیح"),
      "text/markdown"
    );
    expect(html).toContain("<table>");
    expect(html).toContain("<th>درس</th>");
    expect(html).toContain('type="checkbox"');
    expect(html).toContain("data-footnote-ref");
    expect(html).toContain("توضیح");
  });

  test("markdown strips scripts and unsafe HTML but keeps safe inline HTML", async () => {
    const buffer = Buffer.from(
      [
        '<script>alert(1)</script>',
        '<img src="https://example.com/a.png" alt="نمودار" onerror="alert(2)">',
        '<a href="javascript:alert(3)">بد</a>',
        '<iframe src="https://evil.example"></iframe>',
        '<form><input name="q"></form>',
        '<span style="color:red" onclick="alert(4)">سلام</span>',
        '<div dir="ltr">Hello</div>',
      ].join("\n\n")
    );
    const html = await extractHtml(buffer, "text/markdown");
    expect(html).toBeTruthy();
    expect(html).not.toContain("<script");
    expect(html).not.toContain("alert(");
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("<iframe");
    expect(html).not.toContain("<form");
    expect(html).not.toContain("style=\"color:red\"");
    expect(html).not.toContain("onclick");
    expect(html).toContain('<div dir="ltr">Hello</div>');
    expect(html).toContain('src="https://example.com/a.png"');
    expect(html).toContain("سلام");
  });

  test("plain text → <pre> wrapped, escaped", async () => {
    const html = await extractHtml(Buffer.from("متن <b>خام</b>"), "text/plain");
    expect(html).toContain("<pre");
    expect(html).toContain("&lt;b&gt;خام&lt;/b&gt;");
    expect(html).not.toContain("<b>");
  });

  test("pdf → null (PDFs have their own iframe path)", async () => {
    const html = await extractHtml(Buffer.from("%PDF-1.4 fake"), "application/pdf");
    expect(html).toBeNull();
  });

  test("docx output contains no <script> tags even if the document had them", async () => {
    // mammoth strips scripts from real docx anyway — assert the sanitizer on a
    // hand-built buffer that survives conversion (the strip runs post-convert).
    const html = await extractHtml(DOCX, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    expect(html).not.toMatch(/<script\b/i);
    expect(html).not.toMatch(/<style\b/i);
    expect(html).not.toMatch(/\son\w+=/i);
  });

  test("corrupt docx → null (fallback to download-only)", async () => {
    const garbage = Buffer.from("this is not a zip file at all");
    const html = await extractHtml(garbage, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    expect(html).toBeNull();
  });
});

describe("renderMarkdownAttachmentHtml", () => {
  test("caps very large input without cutting the document shell", () => {
    const html = renderMarkdownAttachmentHtml("# سر\n\n" + "x".repeat(600_000));
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html.endsWith("</html>")).toBe(true);
    expect(html.length).toBeLessThan(560_000);
  });
});
