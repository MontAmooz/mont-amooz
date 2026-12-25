import { describe, expect, it } from "vitest";
import {
  exportFile,
  extractPlainText,
  hasTypstTool,
  validateContent,
} from "@/lib/server/pamphlet-engine";
import { validateTypst } from "@/lib/server/pamphlet-engine/typst";
import { EngineCompileError } from "@/lib/server/pamphlet-engine";
import { exportSupportsTarget } from "@/lib/server/pamphlet-engine";

const MINIMAL_DOC = "= عنوان\n\nمتن آزمایشی.";

describe("Typst pamphlet validation (P93.8)", () => {
  it("accepts non-empty content and rejects empty", () => {
    expect(validateTypst(MINIMAL_DOC)).toBeNull();
    expect(validateTypst("   ")).toContain("خالی");
    expect(validateContent("typst", MINIMAL_DOC)).toBeNull();
    expect(validateContent("typst", "")).toContain("خالی");
  });

  it("rejects file and package directives", () => {
    const snippets = [
      '#read("secret.txt")',
      '#image("x.png")',
      '#include("mod.typ")',
      '#import("mod.typ")',
      '#plugin("x")',
      '#sys()',
      '#bibliography("refs.bib")',
      '#csv("data.csv")',
      '#json("data.json")',
      '#toml("data.toml")',
      '#xml("data.xml")',
      '#yaml("data.yaml")',
      '#cbor("data.cbor")',
    ];
    for (const snippet of snippets) {
      const doc = `${MINIMAL_DOC}\n${snippet}`;
      expect(validateTypst(doc)).toContain("مجاز نیست");
    }
    expect(validateTypst(`${MINIMAL_DOC}\n#import "@preview/foo:0.1.0"()`)).toContain("مجاز نیست");
  });

  it("keeps safe set/show and headings", () => {
    const doc = `#set text(font: "Vazirmatn RD")\n= عنوان\n\n*متن* قوی.`;
    expect(validateTypst(doc)).toBeNull();
  });

  it("extracts plain text without commands and markup", () => {
    const text = extractPlainText("typst", MINIMAL_DOC + "\n#set text(font: \"Vazirmatn RD\")");
    expect(text).toContain("عنوان");
    expect(text).toContain("متن آزمایشی");
    expect(text).not.toContain("#set");
  });

  it("reports PDF-only export targets for Typst", () => {
    expect(exportSupportsTarget("typst", "pdf")).toBe(true);
    expect(exportSupportsTarget("typst", "html")).toBe(false);
    expect(exportSupportsTarget("latex", "html")).toBe(false);
  });
});

describe("Typst pamphlet compilation (P93.8)", () => {
  it("rejects HTML export for Typst with a Persian error", async () => {
    await expect(exportFile("typst", MINIMAL_DOC, "html")).rejects.toThrow(EngineCompileError);
    await expect(exportFile("typst", MINIMAL_DOC, "html")).rejects.toThrow("خروجی HTML");
  });

  it("turns a Typst compile failure into a Persian message without server paths", async () => {
    if (!hasTypstTool()) return;
    const broken = "invalid syntax @@@";
    let message = "";
    try {
      await exportFile("typst", broken, "pdf");
    } catch (e) {
      expect(e).toBeInstanceOf(EngineCompileError);
      message = (e as Error).message;
    }
    expect(message).toContain("خطای کامپایل Typst");
    expect(message).not.toContain("/tmp/oeg-typst-");
  }, 40_000);

  it("compiles a Typst document to PDF when typst is installed", async () => {
    if (!hasTypstTool()) return;
    const file = await exportFile("typst", MINIMAL_DOC, "pdf", { title: "جزوهٔ Typst" });
    expect(file).not.toBeNull();
    expect(file!.contentType).toBe("application/pdf");
    expect(file!.fileName).toBe("جزوهٔ Typst.pdf");
    expect(file!.buffer.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  }, 40_000);

  it("blocks foreign file access", async () => {
    expect(validateTypst('#read("secret.txt")')).toContain("مجاز نیست");
  });
});
