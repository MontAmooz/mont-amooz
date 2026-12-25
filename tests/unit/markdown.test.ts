import { describe, expect, it } from "vitest";
import { renderMarkdownToSafeHtml } from "@/lib/markdown";
import { highlightLanguageFor } from "@/lib/markdown-config";

describe("Markdown renderer pipeline (P93.2)", () => {
  it("renders GFM tables", () => {
    const html = renderMarkdownToSafeHtml(
      "| درس | نمره |\n|---|---|\n| ریاضی | ۲۰ |"
    );
    expect(html).toContain("<table>");
    expect(html).toContain("<th>درس</th>");
    expect(html).toContain("<td>ریاضی</td>");
  });

  it("renders GFM task lists as disabled checkboxes", () => {
    const html = renderMarkdownToSafeHtml("- [x] انجام‌شده\n- [ ] باقی‌مانده");
    expect(html).toContain("contains-task-list");
    expect(html).toContain('type="checkbox"');
    expect(html).toContain("disabled");
    expect(html).toContain("task-list-item");
  });

  it("renders GFM strikethrough", () => {
    const html = renderMarkdownToSafeHtml("این ~~حذف~~ شده است");
    expect(html).toContain("<del>حذف</del>");
  });

  it("renders GFM footnotes with refs, section and backref", () => {
    const html = renderMarkdownToSafeHtml(
      "یک ادعا[^1].\n\n[^1]: توضیح پانویس."
    );
    expect(html).toContain('data-footnote-ref');
    expect(html).toContain("footnotes");
    expect(html).toContain("توضیح پانویس.");
    expect(html).toContain("data-footnote-backref");
  });

  it("keeps fenced code language classes for the highlighter", () => {
    const html = renderMarkdownToSafeHtml("```js\nconst x = 1;\n```");
    expect(html).toContain("<pre>");
    expect(html).toContain('class="language-js"');
    expect(html).toContain("const x = 1;");
  });

  it("keeps KaTeX math rendering", () => {
    const html = renderMarkdownToSafeHtml("فرمول $x^2$ و $$\\frac{a}{b}$$");
    expect(html).toContain("katex");
    expect(html).not.toContain("$x^2$");
  });

  it("keeps safe inline HTML and wraps external links safely", () => {
    const html = renderMarkdownToSafeHtml(
      '<div dir="ltr">Hello <strong title="World Health Organization">WHO</strong></div>\n\n[سایت](https://example.com)'
    );
    expect(html).toContain('<div dir="ltr">');
    expect(html).toContain('<strong title="World Health Organization">WHO</strong>');
    expect(html).toContain('href="https://example.com"');
  });

  it("allows http(s) images and strips event handlers", () => {
    const html = renderMarkdownToSafeHtml(
      '<img src="https://example.com/a.png" alt="نمودار" onerror="alert(1)">'
    );
    expect(html).toContain('src="https://example.com/a.png"');
    expect(html).toContain('alt="نمودار"');
    expect(html).not.toContain("onerror");
  });

  it("strips scripts, frames, forms, styles and dangerous URLs", () => {
    const html = renderMarkdownToSafeHtml(
      [
        "<script>alert(1)</script>",
        "<iframe src=\"https://evil.example\"></iframe>",
        "<form action=\"/x\"><input name=\"q\"></form>",
        "<a href=\"javascript:alert(1)\">بد</a>",
        "<img src=\"data:image/svg+xml;base64,AAAA\">",
        "<span style=\"color:red\" onclick=\"alert(1)\">سلام</span>",
      ].join("\n\n")
    );
    expect(html).not.toContain("<script");
    expect(html).not.toContain("alert(1)");
    expect(html).not.toContain("<iframe");
    expect(html).not.toContain("<form");
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("data:image");
    expect(html).not.toContain("style=");
    expect(html).not.toContain("onclick");
    expect(html).toContain("سلام");
  });

  it("does not allow dangerous HTML inside Markdown links or autolinks", () => {
    const html = renderMarkdownToSafeHtml(
      "[بد](javascript:alert(1))\n\n<https://example.com>"
    );
    expect(html).not.toContain("javascript:");
    expect(html).toContain("https://example.com");
  });

  it("maps code fence languages to registered highlighter names", () => {
    expect(highlightLanguageFor("language-js")).toBe("javascript");
    expect(highlightLanguageFor("language-ts")).toBe("typescript");
    expect(highlightLanguageFor("language-sh")).toBe("bash");
    expect(highlightLanguageFor("language-html")).toBe("markup");
    expect(highlightLanguageFor("language-python")).toBe("python");
    expect(highlightLanguageFor("language-unknown")).toBeNull();
    expect(highlightLanguageFor(undefined)).toBeNull();
  });
});
