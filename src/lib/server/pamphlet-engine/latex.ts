// مُنت‌آموز — LaTeX pamphlet format (ADR-0023 §3/§4, P93.7).
// Content is a complete LaTeX document. Compilation runs XeLaTeX in an
// isolated temp directory without shell-escape, with paranoid file access
// (`openin_any=p` / `openout_any=p`), a minimal environment and a hard
// timeout. Foreign file/shell macros are rejected before compilation.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { EngineCompileError, EngineUnavailableError } from "./errors";

const execFileAsync = promisify(execFile);

export const XELATEX_TIMEOUT_MS = 20_000;
const MAX_PDF_BYTES = 20 * 1024 * 1024;

/** Macros/packages that read foreign files or run commands (rejected). */
const FORBIDDEN_MACROS =
  /\\(input|include|includeonly|openin|openout|write18|directlua|shellescape|lstinputlisting|includepdf|subfile|readfile|readline)(?![a-zA-Z])/;
const FORBIDDEN_PACKAGES = /\\(?:usepackage|RequirePackage)\s*(?:\[[^\]]*\])?\s*\{\s*(shellesc|import|verbatimio)\s*\}/;

const COMPLETE_DOC_MESSAGE =
  "محتوای LaTeX باید یک سند کامل باشد: \\documentclass و \\begin{document} … \\end{document}";

/** Structural/security validation for a LaTeX pamphlet (Persian error or null). */
export function validateLatex(content: string): string | null {
  if (!/\\documentclass\b/.test(content)) return COMPLETE_DOC_MESSAGE;
  if (!/\\begin\s*\{document\}/.test(content) || !/\\end\s*\{document\}/.test(content)) {
    return COMPLETE_DOC_MESSAGE;
  }
  const macro = FORBIDDEN_MACROS.exec(content);
  if (macro) return `دستور «\\${macro[1]}» در محتوای LaTeX مجاز نیست`;
  const pkg = FORBIDDEN_PACKAGES.exec(content);
  if (pkg) return `بستهٔ «${pkg[1]}» در محتوای LaTeX مجاز نیست`;
  return null;
}

/** Path to the XeLaTeX binary, or null when not installed/disabled. */
export function resolveXeLatexExecutable(): string | null {
  if (
    process.env.PAMPHLET_ENGINE_DISABLE?.split(",")
      .map((s) => s.trim())
      .some((s) => s === "latex" || s === "xelatex")
  ) {
    return null;
  }
  const configured = process.env.PAMPHLET_XELATEX_PATH || process.env.XELATEX_PATH;
  if (configured) return fs.existsSync(configured) ? configured : null;
  for (const candidate of ["/usr/bin/xelatex", "/usr/local/bin/xelatex"]) {
    if (fs.existsSync(candidate)) return candidate;
  }
  for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
    if (!dir) continue;
    const full = path.join(dir, "xelatex");
    try {
      fs.accessSync(full, fs.constants.X_OK);
      return full;
    } catch {
      /* keep looking */
    }
  }
  return null;
}

/** Whether this server can compile LaTeX pamphlets to PDF. */
export function hasXeLatexTool(): boolean {
  return resolveXeLatexExecutable() !== null;
}

function cleanLog(log: string, tmpDir: string): string {
  return log
    .split(tmpDir)
    .join("")
    .replace(/\/tmp\/oeg-latex-[A-Za-z0-9_-]+/g, "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(-6)
    .join(" | ")
    .slice(0, 700);
}

/**
 * Compiles a complete LaTeX document to PDF in a throwaway directory.
 * Throws EngineUnavailableError when XeLaTeX is missing and
 * EngineCompileError (Persian message, server paths removed) on failure.
 */
export async function compileLatexToPdf(
  content: string,
  timeoutMs = XELATEX_TIMEOUT_MS
): Promise<Buffer> {
  const executable = resolveXeLatexExecutable();
  if (!executable) throw new EngineUnavailableError();
  const validation = validateLatex(content);
  if (validation) throw new EngineCompileError(validation);

  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "oeg-latex-"));
  try {
    await fs.promises.writeFile(path.join(tmpDir, "main.tex"), content, "utf8");
    const env: NodeJS.ProcessEnv = {
      PATH: process.env.PATH ?? "",
      HOME: tmpDir,
      TMPDIR: tmpDir,
      openin_any: "p",
      openout_any: "p",
      shell_escape: "f",
    } as unknown as NodeJS.ProcessEnv;
    let stderr = "";
    try {
      await execFileAsync(
        executable,
        [
          "-no-shell-escape",
          "-interaction=nonstopmode",
          "-halt-on-error",
          "-jobname=main",
          "main.tex",
        ],
        {
          cwd: tmpDir,
          env,
          timeout: timeoutMs,
          killSignal: "SIGKILL",
          maxBuffer: 5 * 1024 * 1024,
        }
      );
    } catch (e) {
      const err = e as { killed?: boolean; signal?: string; stderr?: string; message?: string };
      if (err.killed || err.signal === "SIGKILL") {
        throw new EngineCompileError(
          "کامپایل LaTeX بیش از حد مجاز طول کشید؛ ساختار یا اندازهٔ سند را ساده‌تر کنید"
        );
      }
      stderr = err.stderr ?? err.message ?? "";
      let log = "";
      try {
        log = await fs.promises.readFile(path.join(tmpDir, "main.log"), "utf8");
      } catch {
        /* log may be missing on very early failures */
      }
      const detail = cleanLog(log || stderr, tmpDir);
      throw new EngineCompileError(
        detail ? `خطای کامپایل LaTeX: ${detail}` : "خطای کامپایل LaTeX؛ متن سند را بررسی کنید"
      );
    }

    const pdf = await fs.promises.readFile(path.join(tmpDir, "main.pdf"));
    if (pdf.length === 0) throw new EngineCompileError("خروجی PDF از LaTeX ساخته نشد");
    if (pdf.length > MAX_PDF_BYTES) {
      throw new EngineCompileError("حجم فایل خروجی از حد مجاز بیشتر است");
    }
    return pdf;
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
