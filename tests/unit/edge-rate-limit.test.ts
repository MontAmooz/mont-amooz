// P52: pure edge flood-guard rules (src/lib/server/edge-rate-limit.ts).
import { describe, expect, it } from 'vitest'
import { clientKey, takeRequest } from '@/lib/server/edge-rate-limit'

describe('edge rate limit (P52)', () => {
  it('allows requests up to the limit and blocks the next one', () => {
    const store = new Map()
    const first = takeRequest('1.2.3.4', 1000, store, 3, 10_000)
    expect(first.allowed).toBe(true)
    expect(first.remaining).toBe(2)
    expect(takeRequest('1.2.3.4', 1001, store, 3, 10_000).allowed).toBe(true)
    expect(takeRequest('1.2.3.4', 1002, store, 3, 10_000).allowed).toBe(true)
    const blocked = takeRequest('1.2.3.4', 1003, store, 3, 10_000)
    expect(blocked.allowed).toBe(false)
    expect(blocked.retryAfterSec).toBe(10)
  })

  it('resets after the window', () => {
    const store = new Map()
    for (let i = 0; i < 3; i++) takeRequest('ip', 0, store, 2, 10_000)
    expect(takeRequest('ip', 9_999, store, 2, 10_000).allowed).toBe(false)
    expect(takeRequest('ip', 10_000, store, 2, 10_000).allowed).toBe(true)
  })

  it('keeps separate counters per key', () => {
    const store = new Map()
    takeRequest('a', 0, store, 1, 10_000)
    expect(takeRequest('a', 1, store, 1, 10_000).allowed).toBe(false)
    expect(takeRequest('b', 1, store, 1, 10_000).allowed).toBe(true)
  })

  it('drops expired buckets when the store grows past the cap', () => {
    const store = new Map()
    // one expired bucket is enough to be pruned once the size check triggers
    store.set('old', { count: 1, resetAt: 5 })
    for (let i = 0; i <= 10_000; i++) store.set(`k${i}`, { count: 1, resetAt: 10_000_000 })
    takeRequest('new', 1_000, store, 1, 10_000)
    expect(store.has('old')).toBe(false)
  })

  it('derives the client key from the forwarded headers', () => {
    expect(clientKey(new Headers({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' }))).toBe('203.0.113.7')
    expect(clientKey(new Headers({ 'x-real-ip': '198.51.100.9' }))).toBe('198.51.100.9')
    expect(clientKey(new Headers())).toBe('unknown')
  })
})
