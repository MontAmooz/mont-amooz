import { describe, expect, it } from "vitest";
import {
  renderHtmlDocumentHtml,
  sanitizeHtmlFragment,
} from "@/lib/server/pamphlet-engine/html";
import {
  exportFile,
  extractPlainText,
  hasPdfExportTool,
  renderSafeHtml,
} from "@/lib/server/pamphlet-engine";

describe("HTML pamphlet sanitizer (P93.6)", () => {
  it("keeps safe document markup and strips dangerous elements", () => {
    const raw = [
      '<article dir="rtl"><h2 id="t">عنوان</h2>',
      "<p>متن <strong>مهم</strong> و <a href=\"https://example.com\" onclick=\"x()\">لینک</a></p>",
      '<img src="https://example.com/a.png" alt="نمودار" onerror="alert(1)">',
      "<script>alert(2)</script>",
      "<style>.evil{background:url(//track)}</style>",
      '<iframe src="https://evil.example"></iframe>',
      '<form action="/x"><input name="q"><button>ارسال</button></form>',
      '<a href="javascript:alert(3)">بد</a>',
      '<img src="data:image/svg+xml;base64,AAAA">',
      '<div style="color:red" data-x="1">رنگ</div>',
      "</article>",
    ].join("\n");
    const html = sanitizeHtmlFragment(raw);
    expect(html).toContain("<article");
    expect(html).toContain("<h2");
    expect(html).toContain("عنوان");
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('src="https://example.com/a.png"');
    expect(html).toContain("رنگ");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("alert(");
    expect(html).not.toContain("onerror");
    expect(html).not.toContain("onclick");
    expect(html).not.toContain("<style");
    expect(html).not.toContain(".evil");
    expect(html).not.toContain("<iframe");
    expect(html).not.toContain("<form");
    expect(html).not.toContain("<button");
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("data:image");
    expect(html).not.toContain("color:red");
    expect(html).not.toContain("data-x");
  });

  it("builds a standalone RTL document with escaped title and trusted style only", () => {
    const doc = renderHtmlDocumentHtml("<h1>سلام</h1><script>alert(1)</script>", {
      title: 'جزوهٔ <من>',
    });
    expect(doc).toContain("<!doctype html>");
    expect(doc).toContain('dir="rtl"');
    expect(doc).toContain("<title>جزوهٔ &lt;من&gt;</title>");
    expect(doc).toContain("<h1>سلام</h1>");
    expect(doc).not.toContain("alert(1)");
    expect(doc).toContain(".oeg-markdown");
  });

  it("renders safe HTML fragment and extracts plain text through the engine", () => {
    expect(renderSafeHtml("html", "<p>سلام <b>دنیا</b></p><script>x()</script>")).toBe(
      "<p>سلام <b>دنیا</b></p>"
    );
    expect(extractPlainText("html", "<p>سلام <b>دنیا</b></p>")).toBe("سلام دنیا");
  });

  it("exports sanitized standalone HTML", async () => {
    const file = await exportFile(
      "html",
      '<article><h1>عنوان</h1><script>alert(1)</script><p>متن</p></article>',
      "html",
      { title: "جزوهٔ HTML", subtitle: "نویسنده · نسخهٔ ۱" }
    );
    expect(file).not.toBeNull();
    expect(file!.fileName).toBe("جزوهٔ HTML.html");
    const html = file!.buffer.toString("utf-8");
    expect(html).toContain("<!doctype html>");
    expect(html).toContain("<h1>عنوان</h1>");
    expect(html).toContain("نویسنده · نسخهٔ ۱");
    expect(html).not.toContain("<script");
  });

  it("exports HTML pamphlets to PDF when Chromium is available", async () => {
    if (!hasPdfExportTool()) return;
    const file = await exportFile("html", "<article><h1>عنوان</h1><p>متن آزمایشی</p></article>", "pdf", {
      title: "جزوهٔ HTML",
    });
    expect(file).not.toBeNull();
    expect(file!.contentType).toBe("application/pdf");
    expect(file!.buffer.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  }, 40_000);
});
