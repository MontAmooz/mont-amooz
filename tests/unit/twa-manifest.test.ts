// P74 (PL-15): the TWA scaffold stays consistent with the PWA it wraps.
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'android', 'twa-manifest.json'), 'utf8')) as {
  packageId: string
  host: string
  name: string
  startUrl: string
  display: string
  themeColor: string
  iconUrl: string
  maskableIconUrl: string
  webManifestUrl: string
}

describe('Android TWA scaffold (P74)', () => {
  it('has a valid Android package id and a host', () => {
    expect(manifest.packageId).toMatch(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/)
    expect(manifest.host).toBeTruthy()
    expect(manifest.startUrl).toBe('/')
    expect(manifest.display).toBe('standalone')
  })

  it('points at the PWA manifest and icons that exist in the repo', () => {
    expect(manifest.webManifestUrl.endsWith('/manifest.webmanifest')).toBe(true)
    for (const url of [manifest.iconUrl, manifest.maskableIconUrl]) {
      const file = path.join(root, 'public', new URL(url).pathname.replace(/^\//, ''))
      expect(fs.existsSync(file), file).toBe(true)
    }
  })

  it('uses the PWA theme color', () => {
    const pwa = JSON.parse(fs.readFileSync(path.join(root, 'public', 'manifest.webmanifest'), 'utf8')) as { theme_color: string }
    expect(manifest.themeColor).toBe(pwa.theme_color)
  })
})
