/// <reference types="bun-types" />
// Forward-only SQLite migrations for the runtime image and the ops scripts.
//
//   bun scripts/migrate-db.ts [db-file] [migrations-dir] [--baseline]
//
// Defaults:
//   db-file         $DATABASE_URL without the "file:" prefix
//   migrations-dir  ../prisma/migrations next to this script
//
// Each migration is <migrations-dir>/<name>/migration.sql, applied in name
// order inside one transaction per file and recorded in _montamooz_migrations
// with a sha256 checksum. A non-empty database without a migration history is
// refused: it predates this system, and guessing its schema version could skip
// real changes. Pass --baseline once (after checking it matches the first
// migration) to mark the first migration as applied instead.
//
// Exit codes: 0 success (applied or up to date), 1 migration error, 2 usage.
import { Database } from 'bun:sqlite'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

export const MIGRATIONS_TABLE = '_montamooz_migrations'

export interface Migration {
  name: string
  sql: string
  checksum: string
}

/** Migration files on disk, sorted by name (the apply order). */
export function listMigrations(migrationsDir: string): Migration[] {
  if (!fs.existsSync(migrationsDir)) throw new Error(`migrations directory not found: ${migrationsDir}`)
  return fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
    .map((name) => {
      const sqlFile = path.join(migrationsDir, name, 'migration.sql')
      if (!fs.existsSync(sqlFile)) throw new Error(`missing migration.sql in ${name}`)
      const sql = fs.readFileSync(sqlFile, 'utf8')
      // An empty or comment-only migration is almost always a mistake (e.g. a
      // diff redirected into the wrong file); bun:sqlite would reject it anyway.
      if (!sql.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '').trim()) {
        throw new Error(`migration ${name} has no SQL statements`)
      }
      return { name, sql, checksum: crypto.createHash('sha256').update(sql).digest('hex') }
    })
}

export interface MigrateOptions {
  /** Mark the first migration applied on a pre-existing database (explicit). */
  baseline?: boolean
  log?: (message: string) => void
}

export interface MigrateResult {
  applied: string[]
  baselined: boolean
}

/**
 * Apply pending migrations to the database (created when missing).
 * Throws on checksum drift, an unknown applied migration, or a failed script
 * (which is rolled back, so the database stays at its last good migration).
 */
export function migrate(dbFile: string, migrationsDir: string, options: MigrateOptions = {}): MigrateResult {
  const log = options.log ?? (() => {})
  const migrations = listMigrations(migrationsDir)
  if (migrations.length === 0) throw new Error(`no migrations found in ${migrationsDir}`)

  fs.mkdirSync(path.dirname(dbFile), { recursive: true })
  const db = new Database(dbFile)
  try {
    db.exec('PRAGMA busy_timeout = 5000')

    const userTables = (
      db
        .query("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
        .get() as { n: number }
    ).n

    db.exec(
      `CREATE TABLE IF NOT EXISTS ${MIGRATIONS_TABLE} (
        name TEXT NOT NULL PRIMARY KEY,
        checksum TEXT NOT NULL,
        applied_at TEXT NOT NULL
      )`
    )

    const appliedRows = db
      .query(`SELECT name, checksum FROM ${MIGRATIONS_TABLE} ORDER BY name`)
      .all() as Array<{ name: string; checksum: string }>
    const applied = new Map(appliedRows.map((row) => [row.name, row.checksum]))

    let baselined = false
    if (applied.size === 0 && userTables > 0) {
      if (!options.baseline) {
        throw new Error(
          `database ${dbFile} already has ${userTables} tables but no migration history.\n` +
            `It was created before migrations existed. Verify it matches ${migrations[0].name}, then re-run with --baseline.\n` +
            `(Or restore from a backup and start clean.)`
        )
      }
      const first = migrations[0]
      db.query(`INSERT INTO ${MIGRATIONS_TABLE} (name, checksum, applied_at) VALUES (?, ?, ?)`).run(
        first.name,
        first.checksum,
        new Date().toISOString()
      )
      applied.set(first.name, first.checksum)
      baselined = true
      log(`baselined: ${first.name} marked as applied on the existing database`)
    }

    const known = new Set(migrations.map((migration) => migration.name))
    const unknown = [...applied.keys()].filter((name) => !known.has(name))
    if (unknown.length > 0) {
      throw new Error(
        `database has migrations this build does not know: ${unknown.join(', ')}.\n` +
          `It was created by a newer version. Deploy the matching build or restore a backup.`
      )
    }
    for (const migration of migrations) {
      const recorded = applied.get(migration.name)
      if (recorded !== undefined && recorded !== migration.checksum) {
        throw new Error(
          `checksum mismatch for ${migration.name}: the migration file changed after it was applied.\n` +
            `Never edit an applied migration; add a new one instead.`
        )
      }
    }

    const insert = db.query(
      `INSERT INTO ${MIGRATIONS_TABLE} (name, checksum, applied_at) VALUES (?, ?, ?)`
    )
    const pending = migrations.filter((migration) => !applied.has(migration.name))
    const appliedNow: string[] = []
    for (const migration of pending) {
      db.exec('BEGIN')
      try {
        db.exec(migration.sql)
        insert.run(migration.name, migration.checksum, new Date().toISOString())
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw new Error(
          `migration ${migration.name} failed and was rolled back: ${error instanceof Error ? error.message : String(error)}`
        )
      }
      appliedNow.push(migration.name)
      log(`applied: ${migration.name}`)
    }
    if (appliedNow.length === 0) log(`up to date (${applied.size} migrations)`)
    return { applied: appliedNow, baselined }
  } finally {
    db.close()
  }
}

function usage(): number {
  console.error('usage: migrate-db.ts [db-file] [migrations-dir] [--baseline]')
  return 2
}

/** CLI entry; returns the process exit code. */
export function run(argv: string[]): number {
  const baseline = argv.includes('--baseline')
  const args = argv.filter((arg) => arg !== '--baseline')
  if (args.length > 2) return usage()

  let dbFile = args[0]
  if (!dbFile && process.env.DATABASE_URL) dbFile = process.env.DATABASE_URL.replace(/^file:/, '')
  const migrationsDir = args[1] ?? path.resolve(import.meta.dirname, '..', 'prisma', 'migrations')
  if (!dbFile) return usage()

  try {
    migrate(dbFile, migrationsDir, { baseline, log: (message) => console.log(`migrate-db: ${message}`) })
    return 0
  } catch (error) {
    console.error(`migrate-db: ${error instanceof Error ? error.message : String(error)}`)
    return 1
  }
}

if (import.meta.main) process.exit(run(process.argv.slice(2)))
