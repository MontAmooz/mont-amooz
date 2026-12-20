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
const BG = "#2d2d2d"; // the logo's own square color

fs.mkdirSync(outDir, { recursive: true });

async function plain(size: number): Promise<void> {
  await sharp(logoSvg, { density: 300 }).resize(size, size).png().toFile(path.join(outDir, `icon-${size}.png`));
}

/** Maskable icons keep the mark inside the safe zone (~80% of the canvas). */
async function maskable(size: number): Promise<void> {
  const inner = await sharp(logoSvg, { density: 300 }).resize(Math.round(size * 0.8)).png().toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background: BG } })
    .composite([{ input: inner, gravity: "centre" }])
    .png()
    .toFile(path.join(outDir, `icon-${size}-maskable.png`));
}

await plain(192);
await plain(512);
await maskable(512);
const appleIcon = await sharp(logoSvg, { density: 300 }).resize(180, 180).png().toBuffer();
fs.writeFileSync(path.join(outDir, "apple-touch-icon.png"), appleIcon);
fs.writeFileSync(path.join(root, "src", "app", "apple-icon.png"), appleIcon);

// Browser-tab favicon: the Next app-router convention file (metadata adds the link).
await sharp(logoSvg, { density: 300 })
  .resize(48, 48)
  .png()
  .toFile(path.join(root, "src", "app", "icon.png"));

console.log(`icons written to ${outDir} + src/app/{icon,apple-icon}.png`);
