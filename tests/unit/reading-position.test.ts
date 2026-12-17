// P63 (PL-10, D-023): the reading-position contract and restore algorithm.
import { describe, expect, it } from 'vitest'
import {
  parseReadingPosition,
  parseStoredPosition,
  resolveRestoreTarget,
  sectionSlug,
  type ReadingPosition,
} from '@/lib/reading-position'

const valid = { sectionId: 'مقدمه-۱', sectionIndex: 2, offset: 120, percent: 42.34, versionId: 'ver_1' }

describe('reading position (P63)', () => {
  it('slugs Persian and latin headings stably', () => {
    expect(sectionSlug('مقدمه‌ای بر مشتق')).toBe('مقدمه‌ای-بر-مشتق')
    expect(sectionSlug('  Chapter 2: Limits!  ')).toBe('chapter-2-limits')
    expect(sectionSlug('!!!')).toBe('section')
  })

  it('validates a client position', () => {
    const parsed = parseReadingPosition(valid)
    expect(parsed).not.toBeNull()
    expect(parsed!.percent).toBe(42.3)
    expect(parsed!.updatedAt).toMatch(/Z$/)

    expect(parseReadingPosition(null)).toBeNull()
    expect(parseReadingPosition({ ...valid, sectionId: '' })).toBeNull()
    expect(parseReadingPosition({ ...valid, percent: 101 })).toBeNull()
    expect(parseReadingPosition({ ...valid, sectionIndex: -1 })).toBeNull()
    expect(parseReadingPosition({ ...valid, offset: -5 })).toBeNull()
    expect(parseReadingPosition({ ...valid, versionId: 'x'.repeat(101) })).toBeNull()
  })

  it('reads a stored JSON position and tolerates garbage', () => {
    const saved: ReadingPosition = { ...valid, updatedAt: '2026-12-17T00:00:00.000Z' }
    expect(parseStoredPosition(JSON.stringify(saved))?.sectionId).toBe(valid.sectionId)
    expect(parseStoredPosition('not json')).toBeNull()
    expect(parseStoredPosition('{"nope":true}')).toBeNull()
    expect(parseStoredPosition(null)).toBeNull()
  })

  it('restores the exact section with its offset', () => {
    const sections = [
      { id: 'a', index: 0, top: 0 },
      { id: 'b', index: 1, top: 400 },
      { id: 'c', index: 2, top: 900 },
    ]
    const saved = { ...valid, sectionId: 'b', sectionIndex: 1, offset: 50 }
    expect(resolveRestoreTarget(sections, saved, 2000)).toEqual({ top: 450, kind: 'section' })
  })

  it('falls back to the nearest section, then the percent', () => {
    const sections = [
      { id: 'a', index: 0, top: 0 },
      { id: 'b', index: 1, top: 400 },
      { id: 'c', index: 2, top: 900 },
    ]
    const gone = { ...valid, sectionId: 'deleted', sectionIndex: 2 }
    expect(resolveRestoreTarget(sections, gone, 2000)).toEqual({ top: 900, kind: 'nearest' })
    expect(resolveRestoreTarget([], { ...valid, percent: 50 }, 2000)).toEqual({ top: 1000, kind: 'percent' })
    expect(resolveRestoreTarget(sections, null, 2000)).toEqual({ top: 0, kind: 'none' })
    // never beyond the scrollable range
    expect(resolveRestoreTarget([], { ...valid, percent: 100 }, 1000).top).toBe(1000)
  })
})
