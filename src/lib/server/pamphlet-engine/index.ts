// مُنت‌آموز — shared pamphlet content engine (ADR-0023, P93.4/P93.5).
// One contract for validation, rendering, plain-text extraction and file
// export across formats. Markdown, HTML and LaTeX are complete; Typst
// render/export branches arrive in P93.8 (they return false/null until then).

import fs from "node:fs";
import { chromium } from "playwright-core";
import {
  DEFAULT_PAMPHLET_FORMAT,
  PAMPHLET_FORMAT_LABELS,
  isPamphletFormat,
  type PamphletFormat,
} from "@/lib/constants";
import { renderMarkdownToSafeHtml } from "@/lib/markdown";
import {
  escapeHtml,
  renderMarkdownDocumentHtml,
} from "@/lib/markdown-preview";
import {
  renderHtmlDocumentHtml,
  sanitizeHtmlFragment,
} from "./html";
import { EngineCompileError, EngineUnavailableError } from "./errors";
import { compileLatexToPdf, hasXeLatexTool, validateLatex } from "./latex";
import { compileTypstToPdf, hasTypstTool, stripTypst, validateTypst } from "./typst";

export { EngineCompileError, EngineUnavailableError } from "./errors";
export { hasXeLatexTool, resolveXeLatexExecutable } from "./latex";
export { hasTypstTool, resolveTypstExecutable } from "./typst";

/** ADR-0023 §3 — hard caps for pamphlet content and generated files. */
export const MAX_PAMPHLET_CONTENT_CHARS = 200_000;
export const MAX_EXPORT_BYTES = 20 * 1024 * 1024;
export const EXPORT_TIMEOUT_MS = 20_000;

export type ExportTarget = "pdf" | "html";

export type ExportedFile = {
  buffer: Buffer;
  contentType: string;
  fileName: string;
};

export type ExportOptions = {
  title?: string;
  subtitle?: string;
};

export type EngineCapabilities = Record<
  PamphletFormat,
  { render: boolean; export: boolean }
>;

/** Formats that depend on a server binary (ADR-0023 §5). */
const TOOL_DEPENDENT_FORMATS: readonly PamphletFormat[] = ["latex", "typst"];

/**
 * Tool-dependent formats forced off by the rollout flag `PAMPHLET_ENGINE_DISABLE`
 * (comma-separated; `xelatex` is accepted as an alias for `latex`). `pdf`
 * disables only Chromium and is handled by `hasPdfExportTool`.
 */
export function disabledFormats(): Set<PamphletFormat> {
  const raw = new Set(
    (process.env.PAMPHLET_ENGINE_DISABLE ?? "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
  if (raw.has("xelatex")) raw.add("latex");
  return new Set(TOOL_DEPENDENT_FORMATS.filter((format) => raw.has(format)));
}

/** Whether the rollout flag turns this tool-dependent format off. */
export function isFormatDisabled(format: PamphletFormat): boolean {
  return disabledFormats().has(format);
}

/** Persian message for API gates, or null when the format is enabled. */
export function formatDisabledError(format: PamphletFormat): string | null {
  if (!isFormatDisabled(format)) return null;
  return `قالب «${PAMPHLET_FORMAT_LABELS[format]}» در حال حاضر برای انتشار فعال نیست`;
}

/**
 * What each format can do on this server today (ADR-0023 §5). Markdown and
 * HTML never need a server binary; LaTeX and Typst follow their tool helpers,
 * which already honour `PAMPHLET_ENGINE_DISABLE`.
 */
export function engineCapabilities(): EngineCapabilities {
  return {
    markdown: { render: true, export: true },
    html: { render: true, export: true },
    latex: { render: hasXeLatexTool(), export: hasXeLatexTool() },
    typst: { render: hasTypstTool(), export: hasTypstTool() },
  };
}

/** Whether a format has an export target (LaTeX is PDF-only, ADR-0023 §3). */
export function exportSupportsTarget(format: PamphletFormat, target: ExportTarget): boolean {
  if (format === "markdown" || format === "html") return true;
  if (format === "latex") return target === "pdf";
  if (format === "typst") return target === "pdf";
  return false;
}

/**
 * Parses an optional format from API input. Missing/null/empty → the default
 * (markdown for create) or the caller-provided fallback (e.g. latest version).
 */
export function resolveFormatInput(
  input: unknown,
  fallback: PamphletFormat = DEFAULT_PAMPHLET_FORMAT
): { format: PamphletFormat } | { error: string } {
  if (input === undefined || input === null || input === "") return { format: fallback };
  if (!isPamphletFormat(input)) return { error: "قالب جزوهٔ انتخاب‌شده معتبر نیست" };
  return { format: input };
}

/**
 * Validates content for a format. Returns a Persian error message, or null
 * when the input is acceptable. Minimum-length rules stay with the API.
 */
export function validateContent(format: PamphletFormat, content: string): string | null {
  if (!isPamphletFormat(format)) return "قالب جزوهٔ انتخاب‌شده معتبر نیست";
  if (content.length > MAX_PAMPHLET_CONTENT_CHARS) {
    return `محتوای جزوه حداکثر ${MAX_PAMPHLET_CONTENT_CHARS.toLocaleString("fa-IR")} نویسه است`;
  }
  if (content.includes("\u0000")) return "محتوای جزوه نویسهٔ نامعتبر دارد";
  if (format === "latex") return validateLatex(content);
  if (format === "typst") return validateTypst(content);
  return null;
}

/** Best-effort plain text from LaTeX source (comments/commands stripped). */
function stripLatex(content: string): string {
  return content
    .split("\n")
    .map((line) => line.replace(/(^|[^\\])%.*$/, "$1"))
    .join("\n")
    .replace(/\\(?:begin|end)\s*\{[^}]*\}/g, " ")
    .replace(/\\(?:documentclass|usepackage|RequirePackage)\*?(?:\[[^\]]*\])?(?:\{[^}]*\})?/g, " ")
    .replace(/\\[a-zA-Z@]+\*?(?:\[[^\]]*\])?/g, " ")
    .replace(/[{}$&#^_~]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Safe HTML for display/export. Markdown uses the shared sanitized pipeline;
 * other formats return null until their tasks implement rendering.
 */
export function renderSafeHtml(format: PamphletFormat, content: string): string | null {
  if (format === "markdown") return renderMarkdownToSafeHtml(content);
  if (format === "html") return sanitizeHtmlFragment(content);
  return null;
}

/** Sanitized HTML content for storage (HTML format; ADR-0023 §4). */
export function sanitizeHtmlContent(content: string): string {
  return sanitizeHtmlFragment(content);
}

/** Plain text for search/OCR (best-effort, format-aware). */
export function extractPlainText(format: PamphletFormat, content: string): string {
  if (format === "markdown" || format === "html") {
    const html =
      format === "markdown"
        ? renderMarkdownToSafeHtml(content)
        : sanitizeHtmlFragment(content);
    return html
      .replace(/<[^>]*>/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, " ")
      .trim();
  }
  if (format === "latex") return stripLatex(content);
  if (format === "typst") return stripTypst(content);
  return content.trim();
}

// ---------- export tooling (P93.5) ----------

const CHROMIUM_CANDIDATES = [
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
];

/** Path to the Chromium binary for PDF export, or null when none exists. */
export function resolveChromiumExecutable(): string | null {
  const configured = process.env.PAMPHLET_CHROMIUM_PATH || process.env.CHROMIUM_PATH;
  if (configured) return fs.existsSync(configured) ? configured : null;
  for (const candidate of CHROMIUM_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  try {
    const bundled = chromium.executablePath();
    if (bundled && fs.existsSync(bundled)) return bundled;
  } catch {
    /* playwright browser not installed */
  }
  return null;
}

/** Whether this server can build PDF files (ADR-0023 §3/§5). */
export function hasPdfExportTool(): boolean {
  if (process.env.PAMPHLET_ENGINE_DISABLE?.split(",").map((s) => s.trim()).includes("pdf")) {
    return false;
  }
  return resolveChromiumExecutable() !== null;
}

function safeBaseName(title: string | undefined): string {
  const cleaned = (title ?? "")
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return cleaned || "pamphlet";
}

function exportHeader(options: ExportOptions): string {
  if (!options.title) return "";
  return `<header class="oeg-export-header"><h1>${escapeHtml(options.title)}</h1>${
    options.subtitle ? `<p>${escapeHtml(options.subtitle)}</p>` : ""
  }</header>`;
}

function exportDocument(
  format: "markdown" | "html",
  content: string,
  options: ExportOptions
): string {
  const headerHtml = exportHeader(options);
  if (format === "html") {
    return renderHtmlDocumentHtml(content, { title: options.title, headerHtml });
  }
  return renderMarkdownDocumentHtml(content, { title: options.title, headerHtml });
}

async function renderPdfFromHtml(html: string): Promise<Buffer> {
  const executablePath = resolveChromiumExecutable();
  if (!executablePath) throw new EngineUnavailableError();

  const work = (async () => {
    const browser = await chromium.launch({
      headless: true,
      executablePath,
      args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
    });
    try {
      const page = await browser.newPage();
      await page.setContent(html, { waitUntil: "load", timeout: EXPORT_TIMEOUT_MS });
      const pdf = await page.pdf({
        format: "A4",
        printBackground: true,
        margin: { top: "18mm", bottom: "18mm", left: "16mm", right: "16mm" },
      });
      return Buffer.from(pdf);
    } finally {
      await browser.close().catch(() => undefined);
    }
  })();

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("ساخت فایل PDF بیش از حد مجاز طول کشید")),
      EXPORT_TIMEOUT_MS
    );
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
    void work.catch(() => undefined);
  }
}

/**
 * Builds a downloadable file from pamphlet content. On-demand, never persisted
 * (ADR-0023 §3/§7). Returns null when the format has no export yet; throws
 * EngineUnavailableError when a server tool is missing.
 */
export async function exportFile(
  format: PamphletFormat,
  content: string,
  target: ExportTarget,
  options: ExportOptions = {}
): Promise<ExportedFile | null> {
  const contentError = validateContent(format, content);
  if (contentError) throw new Error(contentError);

  const base = safeBaseName(options.title);
  if (format === "typst") {
    if (target !== "pdf") {
      throw new EngineCompileError("خروجی HTML برای جزوهٔ Typst فعال نیست؛ خروجی PDF را انتخاب کنید");
    }
    if (!hasTypstTool()) throw new EngineUnavailableError();
    const pdf = await compileTypstToPdf(content, EXPORT_TIMEOUT_MS);
    if (pdf.length > MAX_EXPORT_BYTES) {
      throw new EngineCompileError("حجم فایل خروجی از حد مجاز بیشتر است");
    }
    return { buffer: pdf, contentType: "application/pdf", fileName: `${base}.pdf` };
  }
  if (format === "latex") {
    if (target !== "pdf") {
      throw new EngineCompileError("خروجی HTML برای جزوهٔ LaTeX فعال نیست؛ خروجی PDF را انتخاب کنید");
    }
    if (!hasXeLatexTool()) throw new EngineUnavailableError();
    const pdf = await compileLatexToPdf(content, EXPORT_TIMEOUT_MS);
    if (pdf.length > MAX_EXPORT_BYTES) {
      throw new EngineCompileError("حجم فایل خروجی از حد مجاز بیشتر است");
    }
    return { buffer: pdf, contentType: "application/pdf", fileName: `${base}.pdf` };
  }
  if (format !== "markdown" && format !== "html") return null;
  if (target === "html") {
    const html = exportDocument(format, content, options);
    if (Buffer.byteLength(html, "utf-8") > MAX_EXPORT_BYTES) {
      throw new Error("حجم فایل خروجی از حد مجاز بیشتر است");
    }
    return {
      buffer: Buffer.from(html, "utf-8"),
      contentType: "text/html; charset=utf-8",
      fileName: `${base}.html`,
    };
  }

  if (!hasPdfExportTool()) throw new EngineUnavailableError();
  const html = exportDocument(format, content, options);
  const buffer = await renderPdfFromHtml(html);
  if (buffer.length > MAX_EXPORT_BYTES) {
    throw new Error("حجم فایل خروجی از حد مجاز بیشتر است");
  }
  return {
    buffer,
    contentType: "application/pdf",
    fileName: `${base}.pdf`,
  };
}
