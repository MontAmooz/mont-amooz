// P48: deploy-preflight environment rules. checkHost shells out to Docker and
// is exercised by the documented runbook, not here; the pure rules cover every
// blocking decision.
import { describe, expect, it } from 'vitest'
import { checkEnv, parseEnvFile, type Finding } from '../../scripts/deploy-preflight'

function levels(findings: Finding[]): string[] {
  return findings.map((finding) => `${finding.level}:${finding.code}`)
}

const GOOD_SECRET = 'a'.repeat(64)
const HTTPS_ENV = {
  AUTH_SECRET: GOOD_SECRET,
  APP_DOMAIN: 'montamooz.ir',
  COOKIE_SECURE: 'true',
  OCR_ENGINE_URL: 'http://127.0.0.1:8000',
}

describe('deploy-preflight env rules (P48)', () => {
  it('passes a complete HTTPS deployment without warnings', () => {
    const findings = checkEnv(HTTPS_ENV)
    expect(findings.every((finding) => finding.level === 'pass')).toBe(true)
  })

  it('blocks a missing, placeholder or too-short AUTH_SECRET', () => {
    expect(levels(checkEnv({ ...HTTPS_ENV, AUTH_SECRET: '' }))).toContain('fail:AUTH_SECRET_MISSING')
    expect(levels(checkEnv({ ...HTTPS_ENV, AUTH_SECRET: 'replace-with-openssl-rand-hex-32' }))).toContain('fail:AUTH_SECRET_PLACEHOLDER')
    expect(levels(checkEnv({ ...HTTPS_ENV, AUTH_SECRET: 'short' }))).toContain('fail:AUTH_SECRET_SHORT')
    expect(levels(checkEnv({ ...HTTPS_ENV, AUTH_SECRET: 'x'.repeat(20) }))).toContain('warn:AUTH_SECRET_WEAK')
  })

  it('blocks demo seeding in production', () => {
    expect(levels(checkEnv({ ...HTTPS_ENV, SEED_DEMO: 'true' }))).toContain('fail:SEED_DEMO')
    expect(levels(checkEnv({ ...HTTPS_ENV, SEED_DEMO: 'false' }))).not.toContain('fail:SEED_DEMO')
  })

  it('blocks HTTPS deployments with an insecure cookie', () => {
    expect(levels(checkEnv({ ...HTTPS_ENV, COOKIE_SECURE: 'false' }))).toContain('fail:COOKIE_SECURE')
    // Plain HTTP self-host: the cookie stays insecure, but that is a warning, not a blocker.
    expect(levels(checkEnv({ ...HTTPS_ENV, APP_DOMAIN: '', COOKIE_SECURE: 'false' }))).toContain('warn:APP_DOMAIN')
  })

  it('warns when a Secure cookie cannot be sent (no TLS) or the domain looks like a URL', () => {
    expect(levels(checkEnv({ ...HTTPS_ENV, APP_DOMAIN: '' }))).toContain('warn:COOKIE_SECURE')
    expect(levels(checkEnv({ ...HTTPS_ENV, APP_DOMAIN: 'https://montamooz.ir' }))).toContain('warn:APP_DOMAIN_FORMAT')
  })

  it('warns when the OCR engine address is missing', () => {
    expect(levels(checkEnv({ ...HTTPS_ENV, OCR_ENGINE_URL: '' }))).toContain('warn:OCR_ENGINE_URL')
  })

  it('reports the pamphlet rollout flag and stays green when no format is disabled', () => {
    expect(levels(checkEnv(HTTPS_ENV))).toContain('pass:PAMPHLET_ENGINE_DISABLE')
    const disabled = checkEnv({ ...HTTPS_ENV, PAMPHLET_ENGINE_DISABLE: 'latex, typst' })
    expect(levels(disabled)).toContain('warn:PAMPHLET_ENGINE_DISABLE')
    expect(disabled.find((f) => f.code === 'PAMPHLET_ENGINE_DISABLE')?.message).toContain('latex, typst')
  })

  it('parses a dotenv file with comments, quotes and blanks', () => {
    const env = parseEnvFile(
      ['# comment', '', 'AUTH_SECRET=abc', 'APP_DOMAIN="example.com"', "COOKIE_SECURE='true'", 'EMPTY=', 'no-equals-line'].join('\n')
    )
    expect(env).toEqual({ AUTH_SECRET: 'abc', APP_DOMAIN: 'example.com', COOKIE_SECURE: 'true', EMPTY: '' })
  })
})
