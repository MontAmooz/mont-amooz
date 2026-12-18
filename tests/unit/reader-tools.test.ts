// P72 (PL-16): the reader-tool extension contract.
import { describe, expect, it } from 'vitest'
import { getReaderTools, noopReaderTool, registerReaderTool, type ReaderToolContext } from '@/lib/reader-tools'

const context: ReaderToolContext = {
  pamphletId: 'p1',
  versionId: 'v1',
  versionNumber: 1,
  content: '## بخش',
  position: null,
}

describe('reader tools (P72)', () => {
  it('registers tools and lists them by insertion order', () => {
    const before = getReaderTools().length
    registerReaderTool({ id: 'p72-a', title: 'اول', mount: () => null })
    registerReaderTool({ id: 'p72-b', title: 'دوم', mount: (ctx) => ctx.versionNumber })
    const tools = getReaderTools()
    expect(tools).toHaveLength(before + 2)
    expect(tools.slice(-2).map((tool) => tool.id)).toEqual(['p72-a', 'p72-b'])
    expect(tools.at(-1)!.mount(context)).toBe(1)
  })

  it('rejects a duplicate id', () => {
    registerReaderTool({ id: 'p72-dup', title: 'یک', mount: () => null })
    expect(() => registerReaderTool({ id: 'p72-dup', title: 'دو', mount: () => null })).toThrow(
      'reader tool already registered: p72-dup'
    )
  })

  it('ships a no-op example that renders nothing', () => {
    expect(noopReaderTool.mount(context)).toBeNull()
  })
})
