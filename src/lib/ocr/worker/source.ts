// P31.3 — minimal source reader for the worker skeleton.
// Real rendering (poppler for PDFs, sharp normalization, DOCX) is P31.4; this
// module only knows how to turn the already-stored source into page inputs:
// text sources split on the form-feed character, images are a single page.
// Width/height/dpi stay 0 until P31.4 computes real raster metadata.
import type { PrismaClient } from "@prisma/client";
import { OcrEngineError, type OcrPageInput } from "../engine";

/** The slice of storage.ts the worker needs (injected in tests). */
export interface OcrWorkerStorage {
  readFile(storageKey: string, subdir?: string): Promise<Buffer>;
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

  if (contentType.startsWith("image/")) {
    return [
      {
        pageNumber: 1,
        image: buffer,
        mimeType: "image/png",
        width: 0,
        height: 0,
        dpi: 0,
      },
    ];
  }

  throw new OcrEngineError("INVALID_SOURCE", "پردازش این نوع منبع در این نسخه پشتیبانی نمی‌شود");
}
