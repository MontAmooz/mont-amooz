// P64 (PL-14): the version-aware reader cache (offline fallback only).
import { describe, expect, it } from 'vitest'
import {
  cacheLabel,
  clearPdfDownloads,
  exportDownloadId,
  generatedDownloadLabel,
  pdfDownloadLabel,
  readOfflineCopy,
  readPdfDownloads,
  readReadingCache,
  recordPdfDownload,
  removeOfflineCopy,
  removePdfDownload,
  saveOfflineCopy,
  writeReadingCache,
  type CacheStorage,
} from '@/lib/reader-cache'

function memoryStorage(initial: Record<string, string> = {}): CacheStorage & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  }
}

const entry = { versionId: 'ver-2', versionNumber: 2, title: 'جزوهٔ آزمون', content: '## بخش\n\nمتن' }

describe('reader cache (P64)', () => {
  it('round-trips an entry with a save timestamp', () => {
    const storage = memoryStorage()
    writeReadingCache('p1', entry, storage)
    const cached = readReadingCache('p1', storage)
    expect(cached).toMatchObject(entry)
    expect(cached!.savedAt).toMatch(/Z$/)
  })

  it('is per pamphlet', () => {
    const storage = memoryStorage()
    writeReadingCache('p1', entry, storage)
    expect(readReadingCache('p2', storage)).toBeNull()
  })

  it('drops a malformed or expired entry', () => {
    const bad = memoryStorage({ 'ma.reader-cache.p1': '{"versionId":1}' })
    expect(readReadingCache('p1', bad)).toBeNull()
    expect(bad.data.has('ma.reader-cache.p1')).toBe(false)

    const old = memoryStorage({
      'ma.reader-cache.p1': JSON.stringify({ ...entry, savedAt: '2020-01-01T00:00:00.000Z' }),
    })
    expect(readReadingCache('p1', old)).toBeNull()
    expect(old.data.has('ma.reader-cache.p1')).toBe(false)
  })

  it('labels the fallback with its version, never as the latest', () => {
    const label = cacheLabel({ ...entry, savedAt: new Date().toISOString() })
    expect(label).toContain('آفلاین')
    expect(label).toContain('نسخهٔ ۲')
    expect(label).not.toContain('آخرین')
  })

  it('survives a storage that throws', () => {
    const broken: CacheStorage = {
      getItem: () => { throw new Error('denied') },
      setItem: () => { throw new Error('denied') },
      removeItem: () => { throw new Error('denied') },
    }
    expect(readReadingCache('p1', broken)).toBeNull()
    expect(() => writeReadingCache('p1', entry, broken)).not.toThrow()
  })

  it('keeps the explicit offline copy separate from the automatic cache', () => {
    const storage = memoryStorage()
    writeReadingCache('p1', entry, storage)
    saveOfflineCopy('p1', { ...entry, versionNumber: 3 }, storage)
    expect(readReadingCache('p1', storage)!.versionNumber).toBe(2)
    expect(readOfflineCopy('p1', storage)!.versionNumber).toBe(3)
    removeOfflineCopy('p1', storage)
    expect(readOfflineCopy('p1', storage)).toBeNull()
    expect(readReadingCache('p1', storage)).not.toBeNull()
  })

  it('records PDF downloads per attachment and labels them against the online version', () => {
    const storage = memoryStorage()
    recordPdfDownload('p1', { attachmentId: 'a1', fileName: 'one.pdf', versionNumber: 2 }, storage)
    recordPdfDownload('p1', { attachmentId: 'a2', fileName: 'two.pdf', versionNumber: null }, storage)
    const all = readPdfDownloads('p1', storage)
    expect(Object.keys(all).sort()).toEqual(['a1', 'a2'])

    expect(pdfDownloadLabel(all.a1, 2)).toContain('نسخهٔ ۲')
    expect(pdfDownloadLabel(all.a1, 2)).not.toContain('آنلاین')
    // A newer online version is stated explicitly, and the download is never «آخرین».
    const stale = pdfDownloadLabel(all.a1, 5)
    expect(stale).toContain('دانلودشده در این دستگاه')
    expect(stale).toContain('نسخهٔ آنلاین ۵ است')
    expect(stale).not.toContain('آخرین')
    expect(pdfDownloadLabel(all.a2, 5)).toContain('نسخهٔ نامشخص')
    expect(readPdfDownloads('missing', storage)).toEqual({})
  })

  it('records generated exports separately and labels them with file type + version', () => {
    const storage = memoryStorage()
    recordPdfDownload(
      'p1',
      { attachmentId: exportDownloadId('pdf'), fileName: 'جزوه.pdf', versionNumber: 2 },
      storage
    )
    recordPdfDownload(
      'p1',
      { attachmentId: exportDownloadId('html'), fileName: 'جزوه.html', versionNumber: 2 },
      storage
    )
    const all = readPdfDownloads('p1', storage)
    expect(all[exportDownloadId('pdf')].fileName).toBe('جزوه.pdf')
    expect(all[exportDownloadId('html')].downloadedAt).toMatch(/Z$/)

    const pdfLabel = generatedDownloadLabel(all[exportDownloadId('pdf')], 2)
    const htmlLabel = generatedDownloadLabel(all[exportDownloadId('html')], 2)
    expect(pdfLabel).toContain('PDF')
    expect(htmlLabel).toContain('HTML')
    expect(pdfLabel).toContain('نسخهٔ ۲')
    expect(pdfLabel).toContain('فایل دانلودشده در این دستگاه')
    expect(pdfLabel).not.toContain('آخرین')
    expect(pdfLabel).not.toContain('نسخهٔ آنلاین')

    // When the online version moves on, the label names it explicitly and
    // still never pretends the file is the online version.
    const stale = generatedDownloadLabel(all[exportDownloadId('pdf')], 5)
    expect(stale).toContain('نسخهٔ ۲')
    expect(stale).toContain('نسخهٔ آنلاین ۵ است')
    expect(stale).not.toContain('آخرین')
  })

  it('removes one download record and deletes the storage key with the last one', () => {
    const storage = memoryStorage()
    recordPdfDownload('p1', { attachmentId: 'a1', fileName: 'one.pdf', versionNumber: 2 }, storage)
    recordPdfDownload(
      'p1',
      { attachmentId: exportDownloadId('pdf'), fileName: 'جزوه.pdf', versionNumber: 2 },
      storage
    )

    removePdfDownload('p1', 'a1', storage)
    expect(Object.keys(readPdfDownloads('p1', storage))).toEqual([exportDownloadId('pdf')])
    expect(storage.data.has('ma.pdf-downloaded.p1')).toBe(true)

    removePdfDownload('p1', exportDownloadId('pdf'), storage)
    expect(readPdfDownloads('p1', storage)).toEqual({})
    expect(storage.data.has('ma.pdf-downloaded.p1')).toBe(false)

    // Removing an unknown record is a no-op; a broken storage never throws.
    expect(() => removePdfDownload('p1', 'missing', storage)).not.toThrow()
    const broken: CacheStorage = {
      getItem: () => { throw new Error('denied') },
      setItem: () => { throw new Error('denied') },
      removeItem: () => { throw new Error('denied') },
    }
    expect(() => removePdfDownload('p1', 'a1', broken)).not.toThrow()
    expect(() => clearPdfDownloads('p1', broken)).not.toThrow()
  })

  it('clears every download record for the pamphlet without touching others', () => {
    const storage = memoryStorage()
    recordPdfDownload('p1', { attachmentId: 'a1', fileName: 'one.pdf', versionNumber: 2 }, storage)
    recordPdfDownload('p1', { attachmentId: 'a2', fileName: 'two.pdf', versionNumber: 3 }, storage)
    recordPdfDownload('p2', { attachmentId: 'a1', fileName: 'other.pdf', versionNumber: 1 }, storage)

    clearPdfDownloads('p1', storage)
    expect(readPdfDownloads('p1', storage)).toEqual({})
    expect(Object.keys(readPdfDownloads('p2', storage))).toEqual(['a1'])
  })
})
