/// <reference types="bun-types" />
// Generates the PWA icons from public/logo.svg (PL-14).
//
//   bun scripts/generate-icons.ts
//
// Output goes to public/icons/ and is committed: the manifest references it
// and the app itself never renders these at runtime.
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "public", "icons");
const logoSvg = fs.readFileSync(path.join(root, "public", "logo.svg"));
const BG = "#f3f4f6"; // the brand's light background for app icons

fs.mkdirSync(outDir, { recursive: true });

/** The transparent mark rendered at `size * scale`, centered on the brand background. */
async function onBackground(size: number, scale = 1): Promise<Buffer> {
  const inner = await sharp(logoSvg, { density: 300 }).resize(Math.round(size * scale)).png().toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background: BG } })
    .composite([{ input: inner, gravity: "centre" }])
    .png()
    .toBuffer();
}

async function plain(size: number): Promise<void> {
  fs.writeFileSync(path.join(outDir, `icon-${size}.png`), await onBackground(size));
}

/** Maskable icons keep the mark inside the safe zone (~80% of the canvas). */
async function maskable(size: number): Promise<void> {
  fs.writeFileSync(path.join(outDir, `icon-${size}-maskable.png`), await onBackground(size, 0.8));
}

await plain(192);
await plain(512);
await maskable(512);
const appleIcon = await onBackground(180);
fs.writeFileSync(path.join(outDir, "apple-touch-icon.png"), appleIcon);
fs.writeFileSync(path.join(root, "src", "app", "apple-icon.png"), appleIcon);

// Browser-tab favicon: the bare mark on a transparent background
// (the Next app-router convention file; metadata adds the link).
await sharp(logoSvg, { density: 300 })
  .resize(48, 48)
  .png()
  .toFile(path.join(root, "src", "app", "icon.png"));

console.log(`icons written to ${outDir} + src/app/{icon,apple-icon}.png`);
