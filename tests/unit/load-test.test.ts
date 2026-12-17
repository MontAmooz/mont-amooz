// P57: pure helpers of scripts/load-test.ts (percentiles and argument parsing).
import { describe, expect, it } from 'vitest'
import { parseArgs, percentile } from '../../scripts/load-test'

describe('load-test helpers (P57)', () => {
  it('computes nearest-rank percentiles', () => {
    const sorted = Array.from({ length: 100 }, (_, i) => i + 1) // 1..100
    expect(percentile(sorted, 50)).toBe(50)
    expect(percentile(sorted, 95)).toBe(95)
    expect(percentile(sorted, 99)).toBe(99)
    expect(percentile(sorted, 100)).toBe(100)
    expect(percentile([], 95)).toBe(0)
    expect(percentile([7], 95)).toBe(7)
  })

  it('parses the CLI options and defaults', () => {
    const options = parseArgs(['--base-url', 'http://127.0.0.1:3100', '--path', '/api/v1/stats', '--path', '/api/v1/pamphlets', '--concurrency', '5', '--duration', '3'])
    expect(options.baseUrl).toBe('http://127.0.0.1:3100')
    expect(options.paths).toEqual(['/api/v1/stats', '/api/v1/pamphlets'])
    expect(options.concurrency).toBe(5)
    expect(options.durationSec).toBe(3)
    expect(parseArgs(['--base-url', 'http://x']).paths).toEqual(['/api/v1/health'])
  })

  it('rejects bad input', () => {
    expect(() => parseArgs([])).toThrow('--base-url is required')
    expect(() => parseArgs(['--base-url', 'http://x', '--concurrency', '0'])).toThrow('--concurrency')
    expect(() => parseArgs(['--base-url', 'http://x', '--nope'])).toThrow('unknown argument')
  })
})
