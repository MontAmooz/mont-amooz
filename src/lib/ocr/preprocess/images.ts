// P31.4 — image normalization with sharp (design §4.2).
// The engine boundary expects a normalized PNG: EXIF-rotated, bounded,
// grayscale, contrast-stretched and metadata-stripped. Sharp already guards
// decompression bombs through limitInputPixels; the byte cap is checked here.
import sharp from "sharp";
import { OCR_MAX_IMAGE_BYTES, OCR_MAX_SOURCE_PIXELS } from "../constants";
import { OcrEngineError } from "../engine";

/** Longest side fed to the model; larger scans are downscaled (design §4.2). */
export const OCR_IMAGE_MAX_SIDE = 2400;

export interface NormalizeImageOptions {
  /** Defaults to OCR_IMAGE_MAX_SIDE for both sides. */
  maxWidth?: number;
  maxHeight?: number;
  maxInputBytes?: number;
  maxPixels?: number;
}

export interface NormalizedImage {
  /** PNG, metadata stripped. */
  data: Buffer;
  width: number;
  height: number;
}

function toEngineError(e: unknown): OcrEngineError {
  if (e instanceof OcrEngineError) return e;
  const message = e instanceof Error ? e.message : String(e);
  return new OcrEngineError("INVALID_SOURCE", `تصویر قابل پردازش نیست: ${message}`);
}

/**
 * Normalize one source image into the engine input contract. Throws
 * OcrEngineError("INVALID_SOURCE") for oversized or undecodable inputs.
 */
export async function normalizeImage(
  buffer: Buffer,
  opts: NormalizeImageOptions = {}
): Promise<NormalizedImage> {
  const maxInputBytes = opts.maxInputBytes ?? OCR_MAX_IMAGE_BYTES;
  if (buffer.length === 0) throw new OcrEngineError("INVALID_SOURCE", "تصویر خالی است");
  if (buffer.length > maxInputBytes) {
    throw new OcrEngineError("INVALID_SOURCE", "حجم تصویر بیش از حد مجاز است");
  }

  try {
    const { data, info } = await sharp(buffer, {
      limitInputPixels: opts.maxPixels ?? OCR_MAX_SOURCE_PIXELS,
    })
      .rotate() // EXIF orientation first, then geometry
      .resize({
        width: opts.maxWidth ?? OCR_IMAGE_MAX_SIDE,
        height: opts.maxHeight ?? OCR_IMAGE_MAX_SIDE,
        fit: "inside",
        withoutEnlargement: false,
      })
      .grayscale()
      .normalize() // contrast stretch
      .png()
      .toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  } catch (e) {
    throw toEngineError(e);
  }
}
