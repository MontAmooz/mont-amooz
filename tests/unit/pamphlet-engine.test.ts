import { describe, expect, it } from "vitest";
import {
  DEFAULT_PAMPHLET_FORMAT,
  PAMPHLET_FORMATS,
  isPamphletFormat,
} from "@/lib/constants";
import {
  EngineCompileError,
  MAX_PAMPHLET_CONTENT_CHARS,
  engineCapabilities,
  exportFile,
  extractPlainText,
  formatDisabledError,
  hasTypstTool,
  hasXeLatexTool,
  isFormatDisabled,
  renderSafeHtml,
  resolveFormatInput,
  validateContent,
} from "@/lib/server/pamphlet-engine";

describe("pamphlet formats taxonomy (P93.4)", () => {
  it("has four formats with markdown default", () => {
    expect([...PAMPHLET_FORMATS]).toEqual(["markdown", "latex", "typst", "html"]);
    expect(DEFAULT_PAMPHLET_FORMAT).toBe("markdown");
    expect(isPamphletFormat("markdown")).toBe(true);
    expect(isPamphletFormat("html")).toBe(true);
    expect(isPamphletFormat("docx")).toBe(false);
    expect(isPamphletFormat(null)).toBe(false);
  });
});

describe("pamphlet engine contract (P93.4)", () => {
  it("resolves optional format input", () => {
    expect(resolveFormatInput(undefined)).toEqual({ format: "markdown" });
    expect(resolveFormatInput("")).toEqual({ format: "markdown" });
    expect(resolveFormatInput(undefined, "latex")).toEqual({ format: "latex" });
    expect(resolveFormatInput("typst")).toEqual({ format: "typst" });
    expect(resolveFormatInput("bad")).toEqual({ error: "قالب جزوهٔ انتخاب‌شده معتبر نیست" });
  });

  it("validates content size and rejects null bytes", () => {
    expect(validateContent("markdown", "سلام")).toBeNull();
    expect(validateContent("latex", "\\documentclass{article}\n\\begin{document}\nمتن\n\\end{document}")).toBeNull();
    expect(validateContent("latex", "\\section{x}")).toContain("سند کامل");
    expect(validateContent("typst", "= عنوان\n\nمتن")).toBeNull();
    expect(validateContent("typst", "")).toContain("خالی");
    const tooLong = "x".repeat(MAX_PAMPHLET_CONTENT_CHARS + 1);
    expect(validateContent("markdown", tooLong)).toContain("حداکثر");
    expect(validateContent("html", "a\u0000b")).toContain("نامعتبر");
  });

  it("renders markdown through the safe pipeline and marks others pending", () => {
    const html = renderSafeHtml("markdown", "# عنوان\n\n<script>alert(1)</script>");
    expect(html).toContain("<h1>عنوان</h1>");
    expect(html).not.toContain("<script");
    expect(renderSafeHtml("html", "<p onclick=\"x()\">hi</p>")).toBe("<p>hi</p>");
    expect(renderSafeHtml("latex", "\\section{x}")).toBeNull();
    expect(renderSafeHtml("typst", "= x")).toBeNull();
  });

  it("extracts plain text for search", () => {
    expect(extractPlainText("markdown", "# عنوان\n\n**متن** ساده")).toContain("عنوان");
    expect(extractPlainText("markdown", "# عنوان\n\n**متن** ساده")).not.toContain("<h1>");
    const latexText = extractPlainText(
      "latex",
      "\\documentclass{article}\n% comment\n\\begin{document}\nسلام \\textbf{دنیا}\n\\end{document}"
    );
    expect(latexText).toContain("سلام");
    expect(latexText).toContain("دنیا");
    expect(extractPlainText("typst", "= عنوان\n\n*متن* **قوی** #set text(font: \"Vazirmatn RD\")")).toContain("عنوان");
    expect(extractPlainText("typst", "= عنوان\n\n*متن* **قوی** #set text(font: \"Vazirmatn RD\")")).toContain("متن");
    expect(latexText).not.toContain("comment");
    expect(latexText).not.toContain("\\documentclass");
  });

  it("reports capabilities from tool availability and the rollout flag (P93.12)", () => {
    const previous = process.env.PAMPHLET_ENGINE_DISABLE;
    delete process.env.PAMPHLET_ENGINE_DISABLE;
    try {
      const caps = engineCapabilities();
      expect(caps.markdown).toEqual({ render: true, export: true });
      expect(caps.html).toEqual({ render: true, export: true });
      expect(caps.latex.render).toBe(hasXeLatexTool());
      expect(caps.latex.export).toBe(hasXeLatexTool());
      expect(caps.typst.render).toBe(hasTypstTool());
      expect(caps.typst.export).toBe(hasTypstTool());
      expect(isFormatDisabled("latex")).toBe(false);
      expect(formatDisabledError("typst")).toBeNull();

      // The rollout flag covers only tool-dependent formats: naming markdown
      // in the env list must not turn it off.
      process.env.PAMPHLET_ENGINE_DISABLE = "markdown,latex,typst";
      const off = engineCapabilities();
      expect(off.latex).toEqual({ render: false, export: false });
      expect(off.typst).toEqual({ render: false, export: false });
      expect(off.markdown).toEqual({ render: true, export: true });
      expect(off.html).toEqual({ render: true, export: true });
      expect(isFormatDisabled("latex")).toBe(true);
      expect(isFormatDisabled("typst")).toBe(true);
      expect(isFormatDisabled("markdown")).toBe(false);
      expect(formatDisabledError("typst")).toContain("Typst");
      expect(formatDisabledError("typst")).toContain("فعال نیست");
      expect(formatDisabledError("markdown")).toBeNull();

      process.env.PAMPHLET_ENGINE_DISABLE = "xelatex";
      expect(isFormatDisabled("latex")).toBe(true);
      expect(isFormatDisabled("typst")).toBe(false);
    } finally {
      if (previous === undefined) delete process.env.PAMPHLET_ENGINE_DISABLE;
      else process.env.PAMPHLET_ENGINE_DISABLE = previous;
    }
  });

  it("exports Markdown HTML through the safe pipeline (P93.5)", async () => {
    await expect(exportFile("typst", "= عنوان", "html")).rejects.toThrow(EngineCompileError);

    const file = await exportFile("markdown", "# عنوان\n\n<script>alert(1)</script>", "html", {
      title: "جزوهٔ من",
      subtitle: "نویسنده · نسخهٔ ۱",
    });
    expect(file).not.toBeNull();
    expect(file!.contentType).toContain("text/html");
    expect(file!.fileName).toBe("جزوهٔ من.html");
    const html = file!.buffer.toString("utf-8");
    expect(html).toContain("<!doctype html>");
    expect(html).toContain("<title>جزوهٔ من</title>");
    expect(html).toContain("<h1>عنوان</h1>");
    expect(html).toContain("نویسنده · نسخهٔ ۱");
    expect(html).not.toContain("<script");
    expect(html).toContain("dir=\"rtl\"");
  });

  it("exports Markdown PDF when Chromium is available, or fails closed with a clear error", async () => {
    const { hasPdfExportTool, EngineUnavailableError } = await import("@/lib/server/pamphlet-engine");
    if (!hasPdfExportTool()) {
      await expect(
        exportFile("markdown", "# عنوان\n\nمتن کافی برای خروجی آزمایشی.", "pdf")
      ).rejects.toBeInstanceOf(EngineUnavailableError);
      return;
    }
    const file = await exportFile("markdown", "# عنوان\n\nمتن کافی برای خروجی آزمایشی.", "pdf", {
      title: "عنوان آزمایشی",
    });
    expect(file).not.toBeNull();
    expect(file!.contentType).toBe("application/pdf");
    expect(file!.buffer.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  }, 40_000);
});
