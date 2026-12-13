// P31.4 — DOCX preprocessing (design §4.2).
// v1 does not render DOCX pages: the text is the OCR input and OMML equations
// are lost, so their presence is surfaced as a warning instead of silently
// dropping math. DOCX is a ZIP; the two entries we need are read with node:zlib
// rather than a new dependency, with a hard cap against ZIP bombs.
import { inflateRawSync } from "node:zlib";
import mammoth from "mammoth";
import { OCR_MAX_ATTACHMENT_BYTES } from "../constants";
import { OcrEngineError, isOcrEngineError, type OcrPageInput } from "../engine";
import type { OcrWarningCode } from "../types";

/** No single DOCX part may be larger than the whole attachment cap. */
export const MAX_DOCX_PART_BYTES = OCR_MAX_ATTACHMENT_BYTES;

const EOCD_SIG = 0x06054b50;
const CENTRAL_SIG = 0x02014b50;
const LOCAL_SIG = 0x04034b50;

function tooLarge(): OcrEngineError {
  return new OcrEngineError("INVALID_SOURCE", "محتوای فایل Word از حد مجاز بزرگ‌تر است");
}

/**
 * Minimal ZIP entry reader (stored/deflate only, no zip64).
 * shortcut: Word files written by Office/libreoffice/mammoth are small and use
 * these methods; a zip64 archive would need a real ZIP library.
 */
function readZipEntry(zip: Buffer, name: string): Buffer | null {
  const minEocd = 22;
  let eocd = -1;
  const searchStart = Math.max(0, zip.length - 0xffff - minEocd);
  for (let i = zip.length - minEocd; i >= searchStart; i--) {
    if (zip.readUInt32LE(i) === EOCD_SIG) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;

  const count = zip.readUInt16LE(eocd + 10);
  let offset = zip.readUInt32LE(eocd + 16);
  for (let n = 0; n < count; n++) {
    if (offset + 46 > zip.length || zip.readUInt32LE(offset) !== CENTRAL_SIG) return null;
    const method = zip.readUInt16LE(offset + 10);
    const compressedSize = zip.readUInt32LE(offset + 20);
    const uncompressedSize = zip.readUInt32LE(offset + 24);
    const nameLen = zip.readUInt16LE(offset + 28);
    const extraLen = zip.readUInt16LE(offset + 30);
    const commentLen = zip.readUInt16LE(offset + 32);
    const localOffset = zip.readUInt32LE(offset + 42);
    const entryName = zip.toString("utf8", offset + 46, offset + 46 + nameLen);

    if (entryName === name) {
      // The central directory is the entry's declared size: reject before
      // allocating anything (a zip64 marker 0xFFFFFFFF lands here too).
      if (uncompressedSize > MAX_DOCX_PART_BYTES) throw tooLarge();
      if (localOffset + 30 > zip.length || zip.readUInt32LE(localOffset) !== LOCAL_SIG) return null;
      const localNameLen = zip.readUInt16LE(localOffset + 26);
      const localExtraLen = zip.readUInt16LE(localOffset + 28);
      const start = localOffset + 30 + localNameLen + localExtraLen;
      const raw = zip.subarray(start, start + compressedSize);
      if (method === 0) {
        if (raw.length > MAX_DOCX_PART_BYTES) throw tooLarge();
        return Buffer.from(raw);
      }
      if (method === 8) {
        // Declared size can lie: bound the actual inflate as well.
        try {
          return inflateRawSync(raw, { maxOutputLength: MAX_DOCX_PART_BYTES });
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code === "ERR_BUFFER_TOO_LARGE") throw tooLarge();
          throw e;
        }
      }
      return null;
    }
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

/** The main document part, or null when the file is not a readable DOCX. */
export function readDocxDocumentXml(buffer: Buffer): Buffer | null {
  return readZipEntry(buffer, "word/document.xml");
}

/** OMML math (`<m:oMath>` / `<m:oMathPara>`) is not extracted in v1. */
export function hasOmmlMath(documentXml: string): boolean {
  return /<m:oMath(?:Para)?[\s/>]/.test(documentXml);
}

export interface DocxExtraction {
  text: string;
  /** Text-only page inputs (form-feed separated); no raster in v1. */
  pages: OcrPageInput[];
  warnings: OcrWarningCode[];
}

export async function extractDocx(
  buffer: Buffer,
  opts: { maxBytes?: number } = {}
): Promise<DocxExtraction> {
  if (buffer.length === 0) throw new OcrEngineError("INVALID_SOURCE", "فایل Word خالی است");
  if (buffer.length > (opts.maxBytes ?? OCR_MAX_ATTACHMENT_BYTES)) {
    throw new OcrEngineError("INVALID_SOURCE", "حجم فایل Word بیش از حد مجاز است");
  }

  // Container first: a corrupt/oversized document part must be a typed
  // INVALID_SOURCE, never a raw zlib error.
  let documentXml: Buffer | null;
  try {
    documentXml = readDocxDocumentXml(buffer);
  } catch (e) {
    if (isOcrEngineError(e)) throw e;
    const message = e instanceof Error ? e.message : String(e);
    throw new OcrEngineError("INVALID_SOURCE", `ساختار فایل Word معتبر نیست: ${message}`);
  }

  let text: string;
  try {
    text = (await mammoth.extractRawText({ buffer })).value;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    throw new OcrEngineError("INVALID_SOURCE", `فایل Word قابل خواندن نیست: ${message}`);
  }

  const warnings: OcrWarningCode[] = [];
  if (documentXml && hasOmmlMath(documentXml.toString("utf8"))) {
    warnings.push("EQUATIONS_NOT_EXTRACTED");
  }

  const pages: OcrPageInput[] = text
    .split("\f")
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.length > 0)
    .map((chunk, index) => ({
      pageNumber: index + 1,
      // Same text-only page shape the worker uses for Markdown/TXT.
      image: Buffer.from(chunk, "utf8"),
      mimeType: "image/png",
      width: 0,
      height: 0,
      dpi: 0,
      textLayer: chunk,
    }));

  return { text, pages, warnings };
}
