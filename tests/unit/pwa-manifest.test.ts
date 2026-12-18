// P69 (PL-14): the installable-PWA manifest is valid and its icons exist with
// the declared dimensions.
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'public', 'manifest.webmanifest'), 'utf8')) as {
  name?: string
  short_name?: string
  start_url?: string
  display?: string
  lang?: string
  dir?: string
  icons?: Array<{ src: string; sizes: string; type: string; purpose?: string }>
}

/** Width/height from the PNG IHDR chunk (bytes 16..24). */
function pngSize(file: string): { width: number; height: number } {
  const buffer = fs.readFileSync(file)
  expect(buffer.subarray(1, 4).toString()).toBe('PNG')
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) }
}

describe('PWA manifest (P69)', () => {
  it('has the fields an install prompt needs', () => {
    expect(manifest.name).toBeTruthy()
    expect(manifest.short_name).toBeTruthy()
    expect(manifest.start_url).toBe('/')
    expect(manifest.display).toBe('standalone')
    expect(manifest.lang).toBe('fa')
    expect(manifest.dir).toBe('rtl')
  })

  it('ships a 192 and a 512 icon plus a maskable one, all present on disk', () => {
    const icons = manifest.icons ?? []
    expect(icons.some((icon) => icon.sizes === '192x192')).toBe(true)
    expect(icons.some((icon) => icon.sizes === '512x512' && icon.purpose === 'any')).toBe(true)
    expect(icons.some((icon) => icon.sizes === '512x512' && icon.purpose === 'maskable')).toBe(true)
    for (const icon of icons) {
      const file = path.join(root, 'public', icon.src.replace(/^\//, ''))
      expect(fs.existsSync(file), icon.src).toBe(true)
      const [width, height] = icon.sizes.split('x').map(Number)
      expect(pngSize(file)).toEqual({ width, height })
    }
  })

  it('ships the service worker and the apple touch icon', () => {
    expect(fs.existsSync(path.join(root, 'public', 'sw.js'))).toBe(true)
    expect(fs.existsSync(path.join(root, 'public', 'icons', 'apple-touch-icon.png'))).toBe(true)
  })
})
