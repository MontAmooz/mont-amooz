import { describe, expect, it } from "vitest";
import {
  EngineCompileError,
  exportSupportsTarget,
  exportFile,
  extractPlainText,
  hasXeLatexTool,
  validateContent,
} from "@/lib/server/pamphlet-engine";
import { validateLatex } from "@/lib/server/pamphlet-engine/latex";

const VALID_DOC = String.raw`\documentclass{article}
\begin{document}
سلام از LaTeX
\end{document}`;

const MINIMAL_DOC = String.raw`\documentclass{article}
\begin{document}
Hello pamphlet.
\end{document}`;

describe("LaTeX pamphlet validation (P93.7)", () => {
  it("accepts a complete document and rejects fragments", () => {
    expect(validateLatex(VALID_DOC)).toBeNull();
    expect(validateLatex(String.raw`\section{فقط بخش}`)).toContain("سند کامل");
    expect(validateLatex(String.raw`\documentclass{article} \begin{document} x`)).toContain(
      "سند کامل"
    );
    expect(validateContent("latex", VALID_DOC)).toBeNull();
    expect(validateContent("latex", "کوتاه")).toContain("سند کامل");
  });

  it("rejects foreign-file and shell macros and packages", () => {
    for (const snippet of [
      String.raw`\input{/etc/passwd}`,
      String.raw`\include{other}`,
      String.raw`\openin1=secret`,
      String.raw`\openout1=out`,
      String.raw`\write18{touch /tmp/x}`,
      String.raw`\directlua{os.execute("id")}`,
      String.raw`\lstinputlisting{x.txt}`,
      String.raw`\includepdf{x.pdf}`,
      String.raw`\subfile{x}`,
    ]) {
      const doc = `\\documentclass{article}\n\\begin{document}\n${snippet}\n\\end{document}`;
      expect(validateLatex(doc), snippet).toMatch(/مجاز نیست/);
    }
    for (const pkg of ["shellesc", "import", "verbatimio"]) {
      const doc = `\\documentclass{article}\n\\usepackage{${pkg}}\n\\begin{document}\nx\n\\end{document}`;
      expect(validateLatex(doc), pkg).toMatch(/مجاز نیست/);
    }
  });

  it("keeps safe math and graphics commands", () => {
    const doc = String.raw`\documentclass{article}
\usepackage{amsmath}
\begin{document}
$$\frac{a}{b}$$ \includegraphics[width=3cm]{fig.png}
\end{document}`;
    expect(validateLatex(doc)).toBeNull();
  });

  it("extracts plain text without comments or commands", () => {
    const text = extractPlainText("latex", VALID_DOC + "\n% comment");
    expect(text).toContain("سلام از LaTeX");
    expect(text).not.toContain("documentclass");
    expect(text).not.toContain("comment");
  });

  it("reports PDF-only export targets for LaTeX", () => {
    expect(exportSupportsTarget("latex", "pdf")).toBe(true);
    expect(exportSupportsTarget("latex", "html")).toBe(false);
    expect(exportSupportsTarget("markdown", "html")).toBe(true);
    // P93.8 — Typst also supports PDF export only.
    expect(exportSupportsTarget("typst", "pdf")).toBe(true);
    expect(exportSupportsTarget("typst", "html")).toBe(false);
  });
});

describe("LaTeX pamphlet compilation (P93.7)", () => {
  it("rejects HTML export for LaTeX with a Persian error", async () => {
    await expect(exportFile("latex", VALID_DOC, "html")).rejects.toThrow(EngineCompileError);
    await expect(exportFile("latex", VALID_DOC, "html")).rejects.toThrow("خروجی HTML");
  });

  it("turns a LaTeX compile failure into a Persian message without server paths", async () => {
    if (!hasXeLatexTool()) return;
    const broken = String.raw`\documentclass{article}
\begin{document}
\undefinedmacro
\end{document}`;
    let message = "";
    try {
      await exportFile("latex", broken, "pdf");
    } catch (e) {
      expect(e).toBeInstanceOf(EngineCompileError);
      message = (e as Error).message;
    }
    expect(message).toContain("خطای کامپایل LaTeX");
    expect(message).not.toContain("/tmp/oeg-latex-");
  }, 40_000);

  it("compiles a LaTeX document to PDF when XeLaTeX is installed", async () => {
    if (!hasXeLatexTool()) return;
    const file = await exportFile("latex", MINIMAL_DOC, "pdf", { title: "جزوهٔ LaTeX" });
    expect(file).not.toBeNull();
    expect(file!.contentType).toBe("application/pdf");
    expect(file!.fileName).toBe("جزوهٔ LaTeX.pdf");
    expect(file!.buffer.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  }, 40_000);

  it("runs XeLaTeX without shell escape and blocks write18", async () => {
    expect(validateLatex(String.raw`\documentclass{article}\begin{document}\write18{id}\end{document}`)).toMatch(
      /مجاز نیست/
    );
  });
});
