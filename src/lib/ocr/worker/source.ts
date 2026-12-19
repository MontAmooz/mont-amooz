// P31.3/P38 — source reader for the worker.
// Turns the already-stored source into page inputs: text sources split on the
// form-feed character, images are one page normalized to the engine's PNG
// contract (P38 closes the JPEG/WebP mismatch and the decompression-bomb gap).
import type { PrismaClient } from "@prisma/client";
import { OcrEngineError, type OcrPageInput } from "../engine";
import { normalizeImage } from "../preprocess/images";
import { renderPdfPages } from "../preprocess/pdf";

/** The slice of storage.ts the worker needs (injected in tests). */
export interface OcrWorkerStorage {
  readFile(storageKey: string, subdir?: string): Promise<Buffer>;
  /** Best-effort delete used by the retention sweep (P38). */
  deleteFile(storageKey: string, subdir?: string): Promise<void>;
}

export interface OcrSourceJob {
  id: string;
  storageKey: string | null;
  attachment: { storageKey: string; contentType: string } | null;
}

const TEXT_CONTENT_TYPES = new Set(["text/markdown", "text/plain"]);

/**
 * Resolve the source file through the owning row (attachment or OcrUpload),
 * then produce 1..N page inputs. Throws OcrEngineError with a job error code.
 */
export async function loadPageInputs(opts: {
  db: PrismaClient;
  storage: OcrWorkerStorage;
  job: OcrSourceJob;
}): Promise<OcrPageInput[]> {
  const { job, storage } = opts;
  let storageKey: string;
  let subdir: string | undefined;
  let contentType: string;

  if (job.attachment) {
    storageKey = job.attachment.storageKey;
    contentType = job.attachment.contentType;
  } else if (job.storageKey) {
    const upload = await opts.db.ocrUpload.findUnique({
      where: { storageKey: job.storageKey },
      select: { contentType: true },
    });
    if (!upload) throw new OcrEngineError("INVALID_SOURCE", "منبع تبدیل پیدا نشد");
    storageKey = job.storageKey;
    subdir = "ocr-inputs";
    contentType = upload.contentType;
  } else {
    throw new OcrEngineError("INVALID_SOURCE", "منبع تبدیل پیدا نشد");
  }

  let buffer: Buffer;
  try {
    buffer = await storage.readFile(storageKey, subdir);
  } catch {
    throw new OcrEngineError("STORAGE_ERROR", "خواندن فایل منبع ممکن نشد");
  }

  if (TEXT_CONTENT_TYPES.has(contentType)) {
    // shortcut: text pages are not rendered to images until P31.4; the engine
    // only needs the text layer for them (design §4.2 marks text as no-OCR).
    const chunks = buffer
      .toString("utf8")
      .split("\f")
      .map((chunk) => chunk.trim())
      .filter((chunk) => chunk.length > 0);
    return chunks.map((text, index) => ({
      pageNumber: index + 1,
      image: Buffer.from(text, "utf8"),
      mimeType: "image/png",
      width: 0,
      height: 0,
      dpi: 0,
      textLayer: text,
    }));
  }

  if (contentType === "application/pdf") {
    // Render each PDF page to a normalized PNG input; the text layer travels
    // with each page as a second pass for born-digital PDFs (design §4.2).
    const pages: OcrPageInput[] = [];
    for await (const page of renderPdfPages(buffer)) pages.push(page);
    return pages;
  }

  if (contentType.startsWith("image/")) {
    // The engine contract is a normalized PNG regardless of the uploaded
    // format (PNG/JPEG/WebP); normalizeImage also enforces the pixel cap.
    const normalized = await normalizeImage(buffer);
    return [
      {
        pageNumber: 1,
        image: normalized.data,
        mimeType: "image/png",
        width: normalized.width,
        height: normalized.height,
        dpi: 0,
      },
    ];
  }

  throw new OcrEngineError("INVALID_SOURCE", "پردازش این نوع منبع در این نسخه پشتیبانی نمی‌شود");
}
