/// <reference types="bun-types" />
// Pre-deploy checks for the Docker Compose stack (docs/DEPLOYMENT.md §9).
//
//   bun scripts/deploy-preflight.ts [--env-file .env]
//
// Runs from the repo root (or a checkout) on the deployment host before
// `docker compose up -d --build`. Read-only: it inspects the environment,
// the compose/Caddy configuration and the disk, and never starts or changes
// anything. Exit 0 = no blocking finding (warnings allowed), 1 = FAIL.
//
// The environment rules are pure (checkEnv) so they are unit-tested; the
// Docker/disk probes degrade to warnings when the tools are unavailable.
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'

export type Level = 'pass' | 'warn' | 'fail'
export interface Finding {
  level: Level
  code: string
  message: string
}

const BOOLEAN_TRUE = new Set(['true', '1', 'yes'])

/** Environment-file rules; no filesystem or Docker access. */
export function checkEnv(env: Record<string, string | undefined>): Finding[] {
  const findings: Finding[] = []
  const authSecret = env.AUTH_SECRET ?? ''
  const cookieSecure = BOOLEAN_TRUE.has((env.COOKIE_SECURE ?? '').toLowerCase())
  const appDomain = (env.APP_DOMAIN ?? '').trim()
  const ocrEngineUrl = (env.OCR_ENGINE_URL ?? '').trim()

  if (!authSecret) {
    findings.push({ level: 'fail', code: 'AUTH_SECRET_MISSING', message: 'AUTH_SECRET is not set (generate: openssl rand -hex 32)' })
  } else if (authSecret === 'replace-with-openssl-rand-hex-32') {
    findings.push({ level: 'fail', code: 'AUTH_SECRET_PLACEHOLDER', message: 'AUTH_SECRET is still the .env.example placeholder' })
  } else if (authSecret.length < 16) {
    findings.push({ level: 'fail', code: 'AUTH_SECRET_SHORT', message: `AUTH_SECRET is ${authSecret.length} chars; the app requires at least 16` })
  } else if (authSecret.length < 32) {
    findings.push({ level: 'warn', code: 'AUTH_SECRET_WEAK', message: `AUTH_SECRET is only ${authSecret.length} chars; 32+ (openssl rand -hex 32) is recommended` })
  } else {
    findings.push({ level: 'pass', code: 'AUTH_SECRET', message: 'AUTH_SECRET is set and long enough' })
  }

  if (BOOLEAN_TRUE.has((env.SEED_DEMO ?? '').toLowerCase())) {
    findings.push({ level: 'fail', code: 'SEED_DEMO', message: 'SEED_DEMO=true would seed demo accounts/data into production' })
  } else {
    findings.push({ level: 'pass', code: 'SEED_DEMO', message: 'demo seeding is off' })
  }

  if (appDomain) {
    if (!cookieSecure) {
      findings.push({ level: 'fail', code: 'COOKIE_SECURE', message: `APP_DOMAIN=${appDomain} means HTTPS, but COOKIE_SECURE is not true: browsers will not send the session cookie` })
    } else {
      findings.push({ level: 'pass', code: 'COOKIE_SECURE', message: 'HTTPS deployment with a Secure session cookie' })
    }
    if (/[:/]/.test(appDomain)) {
      findings.push({ level: 'warn', code: 'APP_DOMAIN_FORMAT', message: `APP_DOMAIN="${appDomain}" looks like a URL; give a bare host name (example.com)` })
    }
  } else if (cookieSecure) {
    findings.push({ level: 'warn', code: 'COOKIE_SECURE', message: 'COOKIE_SECURE=true without APP_DOMAIN: over plain HTTP the browser will drop the session cookie' })
  } else {
    findings.push({ level: 'warn', code: 'APP_DOMAIN', message: 'APP_DOMAIN is unset: plain HTTP on port 80 (local self-host only, no TLS)' })
  }

  if (!ocrEngineUrl) {
    findings.push({ level: 'warn', code: 'OCR_ENGINE_URL', message: 'OCR_ENGINE_URL is unset: the OCR worker fails closed and restarts until a real engine address is set' })
  } else {
    findings.push({ level: 'pass', code: 'OCR_ENGINE_URL', message: `OCR engine: ${ocrEngineUrl}` })
  }

  // P93.12: rollout flag for tool-dependent pamphlet formats.
  const engineDisabled = (env.PAMPHLET_ENGINE_DISABLE ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  if (engineDisabled.length > 0) {
    findings.push({ level: 'warn', code: 'PAMPHLET_ENGINE_DISABLE', message: `rollout flag keeps these tools/formats off: ${engineDisabled.join(', ')}` })
  } else {
    findings.push({ level: 'pass', code: 'PAMPHLET_ENGINE_DISABLE', message: 'all pamphlet formats/tools are enabled' })
  }

  return findings
}

/** Parse a dotenv file (KEY=value, optional quotes; comments and blanks skipped). */
export function parseEnvFile(content: string): Record<string, string> {
  const env: Record<string, string> = {}
  for (const rawLine of content.split('\n')) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    const key = line.slice(0, eq).trim()
    let value = line.slice(eq + 1).trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    env[key] = value
  }
  return env
}

function docker(args: string[], input?: string): { status: number; stdout: string; stderr: string } {
  const result = spawnSync('docker', args, { encoding: 'utf8', input })
  return { status: result.status ?? -1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' }
}

/** Docker/compose/Caddy/disk probes; tolerant when a tool is unavailable. */
export function checkHost(cwd: string): Finding[] {
  const findings: Finding[] = []

  for (const [label, dir] of [['data/root volume', cwd], ['/tmp', '/tmp']] as const) {
    try {
      const stat = fs.statfsSync(dir)
      const freeGb = (stat.bavail * stat.bsize) / 1024 ** 3
      const minimum = label === '/tmp' ? 2 : 5
      if (freeGb < minimum) {
        findings.push({ level: 'warn', code: 'DISK', message: `${label} has ${freeGb.toFixed(1)} GB free (< ${minimum} GB): builds, OCR pages and backups need space` })
      } else {
        findings.push({ level: 'pass', code: 'DISK', message: `${label} has ${freeGb.toFixed(1)} GB free` })
      }
    } catch {
      findings.push({ level: 'warn', code: 'DISK', message: `could not read free space for ${label}` })
    }
  }

  // P93.7: LaTeX export needs XeLaTeX on the host/image; absent is a warning only.
  const xelatexProbe = spawnSync('sh', ['-c', 'command -v xelatex || true'], { encoding: 'utf8' })
  if ((xelatexProbe.stdout ?? '').trim()) {
    findings.push({ level: 'pass', code: 'LATEX_TOOL', message: `xelatex found: ${(xelatexProbe.stdout ?? '').trim()}` })
  } else {
    findings.push({ level: 'warn', code: 'LATEX_TOOL', message: 'xelatex not found: LaTeX pamphlets will return 503 for PDF export until TeX Live is installed' })
  }

  // P93.8: Typst export needs the typst binary on the host/image.
  const typstProbe = spawnSync('sh', ['-c', 'command -v typst || true'], { encoding: 'utf8' })
  if ((typstProbe.stdout ?? '').trim()) {
    findings.push({ level: 'pass', code: 'TYPST_TOOL', message: `typst found: ${(typstProbe.stdout ?? '').trim()}` })
  } else {
    findings.push({ level: 'warn', code: 'TYPST_TOOL', message: 'typst not found: Typst pamphlets will return 503 for PDF export until Typst is installed' })
  }

  const compose = docker(['compose', 'config', '-q'], undefined)
  if (compose.status === 0) {
    findings.push({ level: 'pass', code: 'COMPOSE', message: 'docker compose config is valid' })
  } else {
    findings.push({ level: 'fail', code: 'COMPOSE', message: `docker compose config failed: ${(compose.stderr || compose.stdout).trim().split('\n').slice(-1)[0]}` })
  }

  const caddyImage = docker(['image', 'inspect', 'caddy:2'])
  if (caddyImage.status !== 0) {
    findings.push({ level: 'warn', code: 'CADDY', message: 'caddy:2 image not available locally; Caddyfile validation skipped (docker compose build pulls it)' })
  } else {
    const caddyfile = `${cwd}/deploy/Caddyfile`
    const validate = docker(
      ['run', '--rm', '-e', 'APP_DOMAIN=example.com', '-v', `${caddyfile}:/etc/caddy/Caddyfile:ro`, 'caddy:2', 'caddy', 'validate', '--config', '/etc/caddy/Caddyfile', '--adapter', 'caddyfile']
    )
    if (validate.status === 0) {
      findings.push({ level: 'pass', code: 'CADDY', message: 'deploy/Caddyfile is valid' })
    } else {
      findings.push({ level: 'fail', code: 'CADDY', message: `deploy/Caddyfile is invalid: ${(validate.stderr || validate.stdout).trim().split('\n').slice(-1)[0]}` })
    }
  }

  // Backup freshness only when the app is already running (upgrade case).
  const ps = docker(['compose', 'ps', '-q', 'app'])
  if (ps.status === 0 && ps.stdout.trim()) {
    const newest = docker(['compose', 'exec', '-T', 'app', 'sh', '-c', 'ls -1t /app/data/backups/montamooz-*.db 2>/dev/null | head -n 1'])
    const file = newest.stdout.trim()
    if (newest.status !== 0 || !file) {
      findings.push({ level: 'warn', code: 'BACKUP', message: 'the app is running but no backup exists yet: run docker compose exec app /app/scripts/backup-db.sh before upgrading' })
    } else {
      const mtime = docker(['compose', 'exec', '-T', 'app', 'sh', '-c', `stat -c %Y "${file}" 2>/dev/null || echo 0`])
      const ageHours = (Date.now() / 1000 - Number(mtime.stdout.trim() || 0)) / 3600
      if (ageHours > 48) {
        findings.push({ level: 'warn', code: 'BACKUP', message: `newest backup is ${ageHours.toFixed(1)} h old: take a fresh one before upgrading` })
      } else {
        findings.push({ level: 'pass', code: 'BACKUP', message: `newest backup is ${ageHours.toFixed(1)} h old` })
      }
    }
  }

  return findings
}

function print(findings: Finding[]): void {
  for (const finding of findings) {
    console.log(`${finding.level.toUpperCase().padEnd(4)} ${finding.code.padEnd(22)} ${finding.message}`)
  }
}

/** CLI entry; returns the process exit code. */
export function run(argv: string[], cwd = process.cwd()): number {
  const envFlag = argv.indexOf('--env-file')
  const envFile = envFlag >= 0 ? argv[envFlag + 1] : `${cwd}/.env`
  if (!envFile || !fs.existsSync(envFile)) {
    console.error(`deploy-preflight: env file not found: ${envFile} (cp .env.example .env and fill it)`)
    return 1
  }
  const env = parseEnvFile(fs.readFileSync(envFile, 'utf8'))
  console.log(`deploy-preflight: env ${envFile}`)
  const findings = [...checkEnv(env), ...checkHost(cwd)]
  print(findings)

  const failures = findings.filter((finding) => finding.level === 'fail')
  const warnings = findings.filter((finding) => finding.level === 'warn')
  console.log(`\n${failures.length === 0 ? 'PREFLIGHT OK' : 'PREFLIGHT FAILED'}: ${failures.length} fail, ${warnings.length} warn`)
  return failures.length === 0 ? 0 : 1
}

if (import.meta.main) process.exit(run(process.argv.slice(2)))
