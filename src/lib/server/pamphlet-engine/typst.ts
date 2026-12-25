// مُنت‌آموز — Typst pamphlet format (ADR-0023 §3/§4, P93.8).
// Content is a complete Typst document. Compilation runs typst in an
// isolated temp directory with `--root` to restrict file access and
// `--offline` to avoid network/package fetches.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { EngineCompileError, EngineUnavailableError } from "./errors";

const execFileAsync = promisify(execFile);

export const TYPST_TIMEOUT_MS = 20_000;
const MAX_PDF_BYTES = 20 * 1024 * 1024;

/** Macros and directives that read arbitrary files or run commands (blocked). */
const FORBIDDEN_DIRECTIVES = /\b(?:read|image|include|import|plugin|sys|bibliography|csv|json|toml|xml|yaml|cbor)\s*\(/gi;

/** Block any `#import` that loads an external package (no `@preview`). */
const FORBIDDEN_IMPORT = /#import\s+(?:"@preview\/|'@preview\/)/;

/** Structural/security validation for a Typst pamphlet (Persian error or null). */
export function validateTypst(content: string): string | null {
  if (content.trim().length === 0) return "محتوای Typst نباید خالی باشد";
  FORBIDDEN_DIRECTIVES.lastIndex = 0;
  if (FORBIDDEN_DIRECTIVES.test(content)) {
    return "ماکروی فایل یا پشته مجاز نیست (read/image/include/import/sys/bibliography/json/toml/xml/yaml/cbor)";
  }
  if (FORBIDDEN_IMPORT.test(content)) {
    return "بستهٔ خارجی (@preview) مجاز نیست";
  }
  return null;
}

/** Path to the Typst binary, or null when not installed/disabled. */
export function resolveTypstExecutable(): string | null {
  if (
    process.env.PAMPHLET_ENGINE_DISABLE?.split(",")
      .map((s) => s.trim())
      .some((s) => s === "typst")
  ) {
    return null;
  }
  const configured = process.env.PAMPHLET_TYPST_PATH || process.env.TYPST_PATH;
  if (configured) return fs.existsSync(configured) ? configured : null;
  for (const candidate of ["/usr/local/bin/typst", "/usr/bin/typst"]) {
    if (fs.existsSync(candidate)) return candidate;
  }
  for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
    if (!dir) continue;
    const full = path.join(dir, "typst");
    try {
      fs.accessSync(full, fs.constants.X_OK);
      return full;
    } catch {
      /* keep looking */
    }
  }
  return null;
}

/** Whether this server can compile Typst pamphlets to PDF. */
export function hasTypstTool(): boolean {
  return resolveTypstExecutable() !== null;
}

function cleanLog(log: string, tmpDir: string): string {
  return log
    .split(tmpDir)
    .join("")
    .replace(/\/tmp\/oeg-typst-[A-Za-z0-9_-]+/g, "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(-8)
    .join(" | ")
    .slice(0, 800);
}

/**
 * Compiles a Typst document to PDF in a throwaway directory.
 * Throws EngineUnavailableError when typst is missing and
 * EngineCompileError (Persian message) on failure.
 */
export async function compileTypstToPdf(
  content: string,
  timeoutMs = TYPST_TIMEOUT_MS
): Promise<Buffer> {
  const executable = resolveTypstExecutable();
  if (!executable) throw new EngineUnavailableError();

  const validation = validateTypst(content);
  if (validation) throw new EngineCompileError(validation);

  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "oeg-typst-"));
  try {
    await fs.promises.writeFile(path.join(tmpDir, "doc.typ"), content, "utf8");

    try {
      await execFileAsync(
        executable,
        ["compile", "--root", tmpDir, "--offline", "doc.typ", "doc.pdf"],
        {
          cwd: tmpDir,
          timeout: timeoutMs,
          killSignal: "SIGKILL",
          maxBuffer: 5 * 1024 * 1024,
        }
      );
    } catch (e) {
      const err = e as { killed?: boolean; signal?: string; stderr?: string; message?: string };
      if (err.killed || err.signal === "SIGKILL") {
        throw new EngineCompileError(
          "کامپایل Typst بیش از حد مجاز طول کشید؛ ساختار یا اندازهٔ سند را ساده‌تر کنید"
        );
      }
      let log = "";
      try {
        log = await fs.promises.readFile(path.join(tmpDir, "doc.pdf.log"), "utf8");
      } catch {
        /* log may be missing */
      }
      const detail = cleanLog(log || (err.stderr ?? err.message ?? ""), tmpDir);
      throw new EngineCompileError(
        detail ? `خطای کامپایل Typst: ${detail}` : "خطای کامپایل Typst؛ متن سند را بررسی کنید"
      );
    }

    const pdf = await fs.promises.readFile(path.join(tmpDir, "doc.pdf"));
    if (pdf.length === 0) throw new EngineCompileError("خروجی PDF از Typst ساخته نشد");
    if (pdf.length > MAX_PDF_BYTES) {
      throw new EngineCompileError("حجم فایل خروجی از حد مجاز بیشتر است");
    }
    return pdf;
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** Best-effort plain text from Typst source (markup and commands stripped). */
export function stripTypst(content: string): string {
  return content
    .replace(FORBIDDEN_DIRECTIVES, "")
    .replace(FORBIDDEN_IMPORT, "")
    // Directives like `#set text(font: "...")` and `#show ...` span the rest
    // of the line; drop that line before stripping inline commands.
    .replace(/#(?:set|show|let)\b[^\n]*/g, " ")
    .replace(/#[\w-]+(?:\.[\w-]+)*(?:\s*\([^)]*\))?/g, " ")
    .replace(/[*_`]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
