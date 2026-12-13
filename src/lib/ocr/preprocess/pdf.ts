// P31.4 — PDF preprocessing (design §4.2).
// Pages are rendered to PNG one at a time with poppler (a system package in the
// worker image, never an npm dependency) so memory stays bounded. The text
// layer, when the PDF has one, travels with each page as a second pass. Page
// count comes from pdfinfo first and is capped at OCR_MAX_PAGES.
import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { OCR_MAX_IMAGE_BYTES, OCR_MAX_PAGES } from "../constants";
import { OcrEngineError, type OcrPageInput } from "../engine";

export const OCR_PDF_DPI = 300;

export interface PdfRenderOptions {
  /** 1-based inclusive range; defaults to the whole document. */
  firstPage?: number;
  lastPage?: number;
  dpi?: number;
  signal?: AbortSignal;
  /** Extract the text layer per page (default true; a scanned PDF yields none). */
  textLayer?: boolean;
  /** Binary overrides for tests/deployments where poppler lives elsewhere. */
  tools?: { pdfinfo?: string; pdftoppm?: string };
}

interface ToolOutput {
  stdout: Buffer;
  stderr: string;
}

/** Spawn with an args array (never a shell), design §8. */
function runTool(command: string, args: string[], signal?: AbortSignal): Promise<ToolOutput> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"], signal });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));
    child.on("error", (e: NodeJS.ErrnoException) => {
      if (e.name === "AbortError" || signal?.aborted) {
        reject(new OcrEngineError("ENGINE_TIMEOUT", "پردازش PDF لغو شد"));
      } else if (e.code === "ENOENT") {
        reject(
          new OcrEngineError(
            "ENGINE_UNAVAILABLE",
            "ابزار رندر PDF (poppler-utils) روی این سرور نصب نیست"
          )
        );
      } else {
        reject(new OcrEngineError("STORAGE_ERROR", `اجرای ${command} ممکن نشد: ${e.message}`));
      }
    });
    child.on("close", (code) => {
      if (signal?.aborted) {
        reject(new OcrEngineError("ENGINE_TIMEOUT", "پردازش PDF لغو شد"));
        return;
      }
      const err = Buffer.concat(stderr).toString("utf8").trim();
      if (code === 0) resolve({ stdout: Buffer.concat(stdout), stderr: err });
      else {
        reject(
          new OcrEngineError(
            "INVALID_SOURCE",
            `پردازش PDF ناموفق بود (${command}${code === null ? "" : `: ${code}`})${err ? `: ${err}` : ""}`
          )
        );
      }
    });
  });
}

/** pdfinfo page count for an already stored PDF file. */
async function countPages(
  pdfPath: string,
  tools: NonNullable<PdfRenderOptions["tools"]>,
  signal?: AbortSignal
): Promise<number> {
  const { stdout } = await runTool(tools.pdfinfo ?? "pdfinfo", [pdfPath], signal);
  const out = stdout.toString("utf8");
  if (/^Encrypted:\s+yes/m.test(out)) {
    throw new OcrEngineError("INVALID_SOURCE", "PDF رمزگذاری‌شده قابل پردازش نیست");
  }
  const match = /^Pages:\s+(\d+)/m.exec(out);
  const pages = match ? Number.parseInt(match[1], 10) : 0;
  if (!Number.isFinite(pages) || pages <= 0) {
    throw new OcrEngineError("INVALID_SOURCE", "تعداد صفحات PDF قابل تشخیص نیست");
  }
  return pages;
}

let pdfWorkerReady = false;
/** Same Turbopack-proof worker path as src/lib/server/extract.ts. */
async function ensurePdfWorker(): Promise<void> {
  if (pdfWorkerReady) return;
  const { PDFParse } = await import("pdf-parse");
  PDFParse.setWorker(
    path.join(process.cwd(), "node_modules", "pdfjs-dist", "legacy", "build", "pdf.worker.mjs")
  );
  pdfWorkerReady = true;
}

/**
 * Per-page text layer (index 0 = page 1). Best effort: a PDF that fails to
 * parse yields undefined entries and rendering still proceeds.
 */
export async function extractPdfTextLayers(data: Buffer): Promise<(string | undefined)[]> {
  try {
    const { PDFParse } = await import("pdf-parse");
    await ensurePdfWorker();
    const parser = new PDFParse({ data: new Uint8Array(data) });
    try {
      const result = await parser.getText();
      const pages: (string | undefined)[] = [];
      for (const page of result.pages) pages[page.num - 1] = page.text.trim() || undefined;
      // An index set to undefined stays a hole; fill so callers can index safely.
      return Array.from(pages, (v) => v);
    } finally {
      await parser.destroy().catch(() => undefined);
    }
  } catch {
    return [];
  }
}

/**
 * Render a PDF to normalized page inputs, one page at a time. The temp
 * directory is removed when the generator finishes, throws, or is returned
 * early by the consumer (`for await … break` calls `return()`).
 *
 * shortcut: a crashed worker can leave one temp dir behind; the OS tmp cleanup
 * owns that case.
 */
export async function* renderPdfPages(
  data: Buffer,
  opts: PdfRenderOptions = {}
): AsyncGenerator<OcrPageInput> {
  if (data.length === 0) throw new OcrEngineError("INVALID_SOURCE", "فایل PDF خالی است");
  const tools = opts.tools ?? {};
  const dpi = opts.dpi ?? OCR_PDF_DPI;

  let dir: string;
  try {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "montamooz-ocr-pdf-"));
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    throw new OcrEngineError("STORAGE_ERROR", `آماده‌سازی پوشهٔ موقت ممکن نشد: ${message}`);
  }

  try {
    const pdfPath = path.join(dir, "source.pdf");
    try {
      await fs.writeFile(pdfPath, data);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      throw new OcrEngineError("STORAGE_ERROR", `نوشتن فایل موقت ممکن نشد: ${message}`);
    }

    const total = await countPages(pdfPath, tools, opts.signal);
    if (total > OCR_MAX_PAGES) {
      throw new OcrEngineError("PAGE_LIMIT_EXCEEDED", `حداکثر ${OCR_MAX_PAGES} صفحه پشتیبانی می‌شود`);
    }

    const first = opts.firstPage ?? 1;
    const last = opts.lastPage ?? total;
    if (first < 1 || last > total || first > last) {
      throw new OcrEngineError(
        "INVALID_SOURCE",
        `بازهٔ صفحات نامعتبر است (${first}..${last} از ${total})`
      );
    }

    const textLayers = opts.textLayer === false ? [] : await extractPdfTextLayers(data);

    for (let page = first; page <= last; page++) {
      const prefix = path.join(dir, `page-${page}`);
      await runTool(
        tools.pdftoppm ?? "pdftoppm",
        ["-png", "-r", String(dpi), "-f", String(page), "-l", String(page), "-singlefile", pdfPath, prefix],
        opts.signal
      );
      const pngPath = `${prefix}.png`;
      let size: number;
      try {
        size = (await fs.stat(pngPath)).size;
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        throw new OcrEngineError("STORAGE_ERROR", `خواندن تصویر صفحه ممکن نشد: ${message}`);
      }
      if (size > OCR_MAX_IMAGE_BYTES) {
        throw new OcrEngineError("INVALID_SOURCE", "تصویر صفحه از حد مجاز بزرگ‌تر است");
      }
      let png: Buffer;
      try {
        png = await fs.readFile(pngPath);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        throw new OcrEngineError("STORAGE_ERROR", `خواندن تصویر صفحه ممکن نشد: ${message}`);
      }
      await fs.rm(pngPath, { force: true });

      let width = 0;
      let height = 0;
      try {
        const meta = await sharp(png).metadata();
        width = meta.width ?? 0;
        height = meta.height ?? 0;
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        throw new OcrEngineError("INVALID_SOURCE", `تصویر رندرشدهٔ صفحه معتبر نیست: ${message}`);
      }
      yield {
        pageNumber: page,
        image: png,
        mimeType: "image/png",
        width,
        height,
        dpi,
        textLayer: textLayers[page - 1],
      };
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}
