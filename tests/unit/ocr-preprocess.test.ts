// Unit tests — P31.4 preprocessing: sharp image normalization, DOCX text +
// OMML detection, and poppler PDF rendering (skipped when poppler is absent).
import { describe, test, expect } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { deflateRawSync } from "node:zlib";
import sharp from "sharp";
import { OcrEngineError } from "../../src/lib/ocr/engine";
import {
  MAX_DOCX_PART_BYTES,
  extractDocx,
  hasOmmlMath,
  readDocxDocumentXml,
} from "../../src/lib/ocr/preprocess/docx";
import { OCR_IMAGE_MAX_SIDE, normalizeImage } from "../../src/lib/ocr/preprocess/images";
import { extractPdfTextLayers, renderPdfPages } from "../../src/lib/ocr/preprocess/pdf";
import type { OcrPageInput } from "../../src/lib/ocr/engine";

const FIXTURES = path.join(process.cwd(), "tests", "fixtures", "ocr");
const E2E_FIXTURES = path.join(process.cwd(), "tests", "e2e", "fixtures");
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function hasCommand(command: string): boolean {
  return !spawnSync(command, ["-v"], { stdio: "ignore" }).error;
}
const hasPoppler = hasCommand("pdfinfo") && hasCommand("pdftoppm");

async function collect(gen: AsyncGenerator<OcrPageInput>): Promise<OcrPageInput[]> {
  const pages: OcrPageInput[] = [];
  for await (const page of gen) pages.push(page);
  return pages;
}

function tempDirs(): Set<string> {
  return new Set(
    fs.readdirSync(os.tmpdir()).filter((entry) => entry.startsWith("montamooz-ocr-pdf-"))
  );
}

interface ZipEntrySpec {
  name: string;
  data: Buffer;
  /** Lie in the central directory (defaults to data.length). */
  declaredSize?: number;
  method?: 0 | 8;
  /** Raw bytes to store instead of compressing data (for corrupt-entry tests). */
  payload?: Buffer;
}

/**
 * Minimal ZIP writer for DOCX bomb tests. CRC fields stay 0: the reader under
 * test does not verify them, it only walks the central directory.
 */
function makeZip(entries: ZipEntrySpec[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const method = entry.method ?? 0;
    const payload = entry.payload ?? (method === 8 ? deflateRawSync(entry.data) : entry.data);
    const declared = entry.declaredSize ?? entry.data.length;
    const name = Buffer.from(entry.name, "utf8");

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(declared, 22);
    local.writeUInt16LE(name.length, 26);
    localParts.push(local, name, payload);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(payload.length, 20);
    central.writeUInt32LE(declared, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, name);

    offset += local.length + name.length + payload.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, centralDir, eocd]);
}

describe("image preprocessing (sharp)", () => {
  test("normalizes a fixture PNG: bounded, grayscale, PNG output", async () => {
    const out = await normalizeImage(fs.readFileSync(path.join(FIXTURES, "sample.png")));

    const meta = await sharp(out.data).metadata();
    expect(meta.format).toBe("png");
    expect(meta.exif).toBeUndefined();
    // 64×48 inside a 2400 box keeps the aspect ratio.
    expect(out.width).toBe(OCR_IMAGE_MAX_SIDE);
    expect(out.height).toBe(1800);
    expect(meta.width).toBe(OCR_IMAGE_MAX_SIDE);
    expect(meta.height).toBe(1800);

    // Grayscale: every sampled pixel has R = G = B (alpha may survive PNG encoding).
    const raw = await sharp(out.data).raw().toBuffer({ resolveWithObject: true });
    const channels = raw.info.channels;
    for (let i = 0; i < Math.min(raw.data.length, channels * 200); i += channels) {
      expect(raw.data[i]).toBe(raw.data[i + 1]);
      expect(raw.data[i]).toBe(raw.data[i + 2]);
    }
  });

  test("applies EXIF orientation before resizing", async () => {
    // The fixture is 20×10 with orientation 6 (rotate 90°): after rotation it
    // is portrait, so the 2400 box yields 1200×2400 instead of 2400×1200.
    const out = await normalizeImage(fs.readFileSync(path.join(FIXTURES, "exif-rotated.jpg")));
    expect(out.width).toBe(1200);
    expect(out.height).toBe(2400);
  });

  test("rejects oversized, undecodable or over-limit inputs as INVALID_SOURCE", async () => {
    const png = fs.readFileSync(path.join(FIXTURES, "sample.png"));

    await expect(normalizeImage(png, { maxInputBytes: 10 })).rejects.toMatchObject({
      code: "INVALID_SOURCE",
    });
    await expect(normalizeImage(png, { maxPixels: 100 })).rejects.toMatchObject({
      code: "INVALID_SOURCE",
    });
    await expect(normalizeImage(Buffer.from("definitely not an image"))).rejects.toMatchObject({
      code: "INVALID_SOURCE",
    });
    await expect(normalizeImage(Buffer.alloc(0))).rejects.toBeInstanceOf(OcrEngineError);
  });
});

describe("DOCX preprocessing (mammoth + OMML detection)", () => {
  const docxPath = path.join(E2E_FIXTURES, "sample.docx");

  test("reads word/document.xml out of the DOCX zip", () => {
    const xml = readDocxDocumentXml(fs.readFileSync(docxPath));
    expect(xml).not.toBeNull();
    expect(xml!.toString("utf8")).toContain("<w:document");
  });

  test("detects OMML math, which v1 cannot extract", () => {
    expect(hasOmmlMath("<m:oMath><m:r><m:t>x</m:t></m:r></m:oMath>")).toBe(true);
    expect(hasOmmlMath("<m:oMathPara/>")).toBe(true);
    expect(hasOmmlMath("<w:p><w:r><w:t>plain</w:t></w:r></w:p>")).toBe(false);
  });

  test("extracts text pages without a math warning for a plain DOCX", async () => {
    const extraction = await extractDocx(fs.readFileSync(docxPath));
    expect(extraction.text).toContain("Hello WordAttachment");
    expect(extraction.pages.length).toBeGreaterThan(0);
    expect(extraction.pages[0].textLayer).toBeTruthy();
    expect(extraction.warnings).toEqual([]);
  });

  test("rejects an empty DOCX", async () => {
    await expect(extractDocx(Buffer.alloc(0))).rejects.toMatchObject({ code: "INVALID_SOURCE" });
  });

  test("rejects a part whose declared uncompressed size exceeds the cap", async () => {
    for (const declaredSize of [MAX_DOCX_PART_BYTES + 1, 0xffffffff]) {
      const docx = makeZip([
        { name: "word/document.xml", data: Buffer.from("<w:document/>"), declaredSize },
      ]);
      await expect(extractDocx(docx)).rejects.toMatchObject({ code: "INVALID_SOURCE" });
    }
  });

  test("bounds the actual inflate when the declared size lies", async () => {
    // Declared tiny, inflates to cap+1 → ERR_BUFFER_TOO_LARGE is mapped.
    const bomb = makeZip([
      {
        name: "word/document.xml",
        data: Buffer.alloc(MAX_DOCX_PART_BYTES + 1),
        declaredSize: 100,
        method: 8,
      },
    ]);
    await expect(extractDocx(bomb)).rejects.toMatchObject({ code: "INVALID_SOURCE" });
  });

  test("maps a corrupt document part to INVALID_SOURCE", async () => {
    const corrupt = makeZip([
      {
        name: "word/document.xml",
        data: Buffer.from("x"),
        payload: Buffer.from("this is not a deflate stream"),
        declaredSize: 1,
        method: 8,
      },
    ]);
    await expect(extractDocx(corrupt)).rejects.toMatchObject({ code: "INVALID_SOURCE" });
  });
});

describe("PDF preprocessing (poppler)", () => {
  const pdfPath = path.join(E2E_FIXTURES, "sample.pdf");

  test("extracts the PDF text layer per page", async () => {
    const layers = await extractPdfTextLayers(fs.readFileSync(pdfPath));
    expect(layers[0]).toContain("MontAmooz");
  });

  test("reports a typed error when the poppler binary is missing", async () => {
    const pdf = fs.readFileSync(pdfPath);
    await expect(
      collect(renderPdfPages(pdf, { tools: { pdfinfo: "/nonexistent/pdfinfo-binary" } }))
    ).rejects.toMatchObject({ code: "ENGINE_UNAVAILABLE" });
  });

  test.skipIf(!hasPoppler)("renders pages one at a time and cleans its temp dir", async () => {
    const before = tempDirs();
    const pages = await collect(renderPdfPages(fs.readFileSync(pdfPath), { dpi: 72 }));

    expect(pages).toHaveLength(1);
    expect(pages[0].pageNumber).toBe(1);
    expect(pages[0].image.subarray(0, 8)).toEqual(PNG_MAGIC);
    expect(pages[0].mimeType).toBe("image/png");
    expect(pages[0].width).toBeGreaterThan(0);
    expect(pages[0].height).toBeGreaterThan(0);
    expect(pages[0].dpi).toBe(72);
    expect(pages[0].textLayer).toContain("MontAmooz");

    const after = tempDirs();
    for (const dir of after) expect(before.has(dir)).toBe(true);
  });

  test.skipIf(!hasPoppler)("cleans the temp dir when the consumer stops early", async () => {
    const before = tempDirs();
    const gen = renderPdfPages(fs.readFileSync(pdfPath), { dpi: 72 });
    const first = await gen.next();
    expect(first.done).toBe(false);
    await gen.return(undefined);

    const after = tempDirs();
    for (const dir of after) expect(before.has(dir)).toBe(true);
  });

  test.skipIf(!hasPoppler)("rejects an out-of-range page window", async () => {
    const pdf = fs.readFileSync(pdfPath);
    await expect(collect(renderPdfPages(pdf, { firstPage: 2 }))).rejects.toMatchObject({
      code: "INVALID_SOURCE",
    });
  });

  test.skipIf(!hasPoppler)("rejects a corrupt PDF as INVALID_SOURCE", async () => {
    await expect(collect(renderPdfPages(Buffer.from("not a pdf at all")))).rejects.toMatchObject({
      code: "INVALID_SOURCE",
    });
  });
});
