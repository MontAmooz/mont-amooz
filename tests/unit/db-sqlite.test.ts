// P40: the app's SQLite connection runs in WAL with a busy timeout so the OCR
// worker (a second writer on the same file) does not turn concurrent writes
// into SQLITE_BUSY. WAL persists in the file; the busy timeout is per
// connection and is delivered through the `socket_timeout` URL parameter.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { PrismaClient } from '@prisma/client'

type AppDbModule = typeof import('@/lib/db')

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oeg-p40-db-'))
const dbPath = path.join(dir, 'app.db')
const clients: PrismaClient[] = []
let app: AppDbModule

/** Import src/lib/db.ts fresh under the given DATABASE_URL. */
async function loadAppDb(url: string | undefined): Promise<AppDbModule> {
  if (url === undefined) delete process.env.DATABASE_URL
  else process.env.DATABASE_URL = url
  vi.resetModules()
  const g = globalThis as Record<string, unknown>
  delete g.prisma
  delete g.prismaReady
  const mod = await import('@/lib/db')
  clients.push(mod.db)
  return mod
}

function value(rows: unknown[]): string {
  return String(Object.values(rows[0] as Record<string, unknown>)[0])
}

describe('sqlite app connection (P40)', () => {
  beforeAll(async () => {
    app = await loadAppDb(`file:${dbPath}`)
    await app.dbReady
  })

  afterAll(async () => {
    for (const client of clients) await client.$disconnect().catch(() => {})
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('adds the busy timeout to SQLite URLs without dropping existing params', () => {
    expect(app.withSqliteBusyTimeout('file:./db/custom.db')).toBe(
      'file:./db/custom.db?socket_timeout=5'
    )
    expect(app.withSqliteBusyTimeout('file:./db/custom.db?connection_limit=1')).toBe(
      'file:./db/custom.db?connection_limit=1&socket_timeout=5'
    )
    expect(app.withSqliteBusyTimeout('file:./db/custom.db?socket_timeout=9')).toBe(
      'file:./db/custom.db?socket_timeout=9'
    )
    expect(app.withSqliteBusyTimeout('postgresql://localhost/montamooz')).toBe(
      'postgresql://localhost/montamooz'
    )
    expect(app.withSqliteBusyTimeout(undefined)).toBeUndefined()
  })

  it('runs the app database in WAL mode with the configured busy timeout', async () => {
    expect(value(await app.db.$queryRawUnsafe('PRAGMA journal_mode'))).toBe('wal')
    expect(value(await app.db.$queryRawUnsafe('PRAGMA busy_timeout'))).toBe('5000')
  })

  it('makes a second writer wait instead of failing with SQLITE_BUSY', async () => {
    await app.db.$executeRawUnsafe(
      'CREATE TABLE IF NOT EXISTS probe (id INTEGER PRIMARY KEY, value TEXT)'
    )
    const writer = new PrismaClient({ datasourceUrl: `file:${dbPath}?socket_timeout=5` })
    clients.push(writer)

    let lockAcquired!: () => void
    const locked = new Promise<void>((resolve) => (lockAcquired = resolve))
    const holdMs = 300
    const held = app.db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe("INSERT INTO probe (value) VALUES ('first')")
      lockAcquired()
      await new Promise((resolve) => setTimeout(resolve, holdMs))
    })

    await locked
    const started = Date.now()
    // WAL allows one writer: this blocks on the busy handler, it must not throw.
    await writer.$executeRawUnsafe("INSERT INTO probe (value) VALUES ('second')")
    const waited = Date.now() - started
    await held

    expect(waited).toBeGreaterThanOrEqual(holdMs / 2)
    expect(value(await app.db.$queryRawUnsafe('SELECT COUNT(*) AS n FROM probe'))).toBe('2')
  })

  it('does not crash when the database cannot be opened', async () => {
    const missing = path.join(dir, 'missing', 'nested', 'app.db')
    const mod = await loadAppDb(`file:${missing}`)
    await expect(mod.dbReady).resolves.toBeUndefined()
  })
})
