// P47: scripts/migrate-db.ts is the only schema path of the runtime image.
// The tests spawn the real CLI with bun and use small fixture migrations, so
// each rule (order, idempotency, baseline, checksum, rollback) is isolated.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const ROOT = process.cwd()
const TOOL = path.join(ROOT, 'scripts', 'migrate-db.ts')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oeg-p47-migrate-'))

function runMigrate(dbFile: string, migrationsDir?: string, ...flags: string[]) {
  const args = [TOOL, dbFile, ...(migrationsDir ? [migrationsDir] : []), ...flags]
  const result = spawnSync('bun', args, { encoding: 'utf8' })
  return { status: result.status ?? -1, stdout: result.stdout, stderr: result.stderr }
}

// bun:sqlite is only guaranteed under bun, not under the vitest worker.
function readScalar(file: string, sql: string): string {
  const script = `import { Database } from "bun:sqlite";
const db = new Database(process.env.P47_DB, { readonly: true });
try { console.log(String(Object.values(db.query(process.env.P47_SQL).get() ?? {})[0] ?? "")); } finally { db.close(); }`
  const result = spawnSync('bun', ['-e', script], {
    encoding: 'utf8',
    env: { ...process.env, P47_DB: file, P47_SQL: sql },
  })
  expect(result.status).toBe(0)
  return result.stdout.trim()
}

let counter = 0
function migrationsFixture(build: (migrationsDir: string) => void): string {
  const migrationsDir = path.join(dir, `migrations-${++counter}`)
  fs.mkdirSync(migrationsDir, { recursive: true })
  build(migrationsDir)
  return migrationsDir
}

function addMigration(migrationsDir: string, name: string, sql: string): void {
  fs.mkdirSync(path.join(migrationsDir, name), { recursive: true })
  fs.writeFileSync(path.join(migrationsDir, name, 'migration.sql'), sql)
}

function newDbPath(): string {
  return path.join(dir, `db-${++counter}.db`)
}

afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('migrate-db (P47)', () => {
  let twoMigrations: string
  beforeAll(() => {
    twoMigrations = migrationsFixture((m) => {
      addMigration(m, '0001_init', 'CREATE TABLE a (id INTEGER PRIMARY KEY, body TEXT);\nINSERT INTO a (body) VALUES (\'one\');\n')
      addMigration(m, '0002_more', 'CREATE TABLE b (id INTEGER PRIMARY KEY);\n')
    })
  })

  it('applies all migrations in order to a fresh database', () => {
    const db = newDbPath()
    const result = runMigrate(db, twoMigrations)
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('applied: 0001_init')
    expect(result.stdout).toContain('applied: 0002_more')
    expect(readScalar(db, "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name IN ('a','b')")).toBe('2')
    expect(readScalar(db, 'SELECT COUNT(*) AS n FROM a')).toBe('1')
    expect(readScalar(db, 'SELECT COUNT(*) AS n FROM _montamooz_migrations')).toBe('2')
  })

  it('is a no-op when the database is up to date', () => {
    const db = newDbPath()
    expect(runMigrate(db, twoMigrations).status).toBe(0)
    const again = runMigrate(db, twoMigrations)
    expect(again.status).toBe(0)
    expect(again.stdout).toContain('up to date (2 migrations)')
  })

  it('refuses a pre-existing database without history until --baseline', () => {
    const db = newDbPath()
    // A database created the old way (init.sql / db push): schema, no history.
    const initSql = path.join(dir, 'legacy-init.sql')
    fs.writeFileSync(initSql, 'CREATE TABLE a (id INTEGER PRIMARY KEY, body TEXT);\n')
    const exec = spawnSync('bun', [path.join(ROOT, 'scripts', 'sqlite-tool.ts'), 'exec', db, initSql], { encoding: 'utf8' })
    expect(exec.status).toBe(0)

    const refused = runMigrate(db, twoMigrations)
    expect(refused.status).toBe(1)
    expect(refused.stderr).toContain('--baseline')

    const baselined = runMigrate(db, twoMigrations, '--baseline')
    expect(baselined.status).toBe(0)
    expect(baselined.stdout).toContain('baselined: 0001_init')
    expect(baselined.stdout).toContain('applied: 0002_more')
    expect(readScalar(db, "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name='b'")).toBe('1')
  })

  it('fails when an applied migration file changed (checksum drift)', () => {
    const drift = migrationsFixture((m) => {
      addMigration(m, '0001_init', 'CREATE TABLE a (id INTEGER PRIMARY KEY);\n')
    })
    const db = newDbPath()
    expect(runMigrate(db, drift).status).toBe(0)
    fs.appendFileSync(path.join(drift, '0001_init', 'migration.sql'), '\n-- edited after apply\n')
    const result = runMigrate(db, drift)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('checksum mismatch for 0001_init')
  })

  it('fails when the database has migrations this build does not know', () => {
    const db = newDbPath()
    expect(runMigrate(db, twoMigrations).status).toBe(0)
    const script = `import { Database } from "bun:sqlite";
const db = new Database(process.env.P47_DB);
db.query("INSERT INTO _montamooz_migrations (name, checksum, applied_at) VALUES ('9999_future', 'x', 'now')").run();
db.close();`
    expect(spawnSync('bun', ['-e', script], { encoding: 'utf8', env: { ...process.env, P47_DB: db } }).status).toBe(0)
    const result = runMigrate(db, twoMigrations)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('9999_future')
  })

  it('rolls a failed migration back and keeps the last good one', () => {
    const failing = migrationsFixture((m) => {
      addMigration(m, '0001_ok', 'CREATE TABLE a (id INTEGER PRIMARY KEY);\n')
      addMigration(m, '0002_bad', 'CREATE TABLE b (id INTEGER PRIMARY KEY);\nINSERT INTO missing_table VALUES (1);\n')
    })
    const db = newDbPath()
    const result = runMigrate(db, failing)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('0002_bad failed and was rolled back')
    expect(readScalar(db, "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name='b'")).toBe('0')
    expect(readScalar(db, 'SELECT COUNT(*) AS n FROM _montamooz_migrations')).toBe('1')
  })

  it('applies the committed baseline to a fresh database', () => {
    const db = newDbPath()
    const result = runMigrate(db) // default migrations dir: prisma/migrations
    expect(result.status).toBe(0)
    expect(readScalar(db, "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name='User'")).toBe('1')
    expect(runMigrate(db).stdout).toContain('up to date')
  })

  it('rejects an empty migration file', () => {
    const empty = migrationsFixture((m) => addMigration(m, '0001_empty', '-- nothing here\n'))
    const result = runMigrate(newDbPath(), empty)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('0001_empty has no SQL statements')
  })

  it('fails with a usage error when the migrations directory is missing', () => {
    const result = runMigrate(newDbPath(), path.join(dir, 'does-not-exist'))
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('migrations directory not found')
  })
})
