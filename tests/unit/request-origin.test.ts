// P56 (auth review): the proxy's same-origin rule for unsafe API requests.
import { describe, expect, it } from 'vitest'
import { isAllowedOrigin } from '@/lib/server/request-origin'

describe('request origin guard (P56)', () => {
  it('never blocks safe methods', () => {
    for (const method of ['GET', 'HEAD', 'OPTIONS']) {
      expect(isAllowedOrigin(method, 'https://evil.example', 'montamooz.ir')).toBe(true)
    }
  })

  it('allows non-browser requests without an Origin header', () => {
    expect(isAllowedOrigin('POST', null, 'montamooz.ir')).toBe(true)
  })

  it('allows same-host unsafe requests (with and without a port)', () => {
    expect(isAllowedOrigin('POST', 'https://montamooz.ir', 'montamooz.ir')).toBe(true)
    expect(isAllowedOrigin('POST', 'http://localhost:3100', 'localhost:3100')).toBe(true)
    expect(isAllowedOrigin('DELETE', 'http://127.0.0.1:3002', '127.0.0.1:3002')).toBe(true)
  })

  it('rejects cross-site unsafe requests', () => {
    expect(isAllowedOrigin('POST', 'https://evil.example', 'montamooz.ir')).toBe(false)
    expect(isAllowedOrigin('PATCH', 'http://localhost:4000', 'localhost:3100')).toBe(false)
  })

  it('rejects a null or malformed Origin', () => {
    expect(isAllowedOrigin('POST', 'null', 'montamooz.ir')).toBe(false)
    expect(isAllowedOrigin('POST', 'not a url', 'montamooz.ir')).toBe(false)
  })

  it('rejects when the host is unknown', () => {
    expect(isAllowedOrigin('POST', 'https://montamooz.ir', null)).toBe(false)
  })
})
