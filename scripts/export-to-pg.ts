/// <reference types="bun-types" />
// Export a SQLite database as PostgreSQL INSERT statements (data part of the
// PostgreSQL migration, ADR-0002/ADR-0015).
//
//   bun scripts/export-to-pg.ts <sqlite-db> [--counts <file.tsv>] > data.sql
//
// Value mapping (Prisma on SQLite -> Prisma on PostgreSQL):
//   BOOLEAN    0/1             -> FALSE/TRUE
//   DATETIME   milliseconds    -> '2026-12-17T07:00:00.000Z' (UTC timestamp)
//   TEXT                      -> quoted, single quotes doubled
//   INTEGER / REAL            -> number
//   NULL                      -> NULL
//
// Tables are exported in name order. Import with foreign checks disabled in
// one transaction (`SET LOCAL session_replication_role = replica;` as a
// superuser) or in dependency order; the rehearsal script does the former.
// `--counts` writes "table<TAB>rows" lines so the imported database can be
// validated table by table.
import fs from 'node:fs'

export interface Column {
  name: string
  type: string
}

/** One SQLite value as a PostgreSQL literal for the target column type. */
export function formatSqlValue(type: string, value: unknown): string {
  if (value === null || value === undefined) return 'NULL'
  const t = type.toUpperCase()
  if (t.includes('BOOL')) return value ? 'TRUE' : 'FALSE'
  if (t.includes('DATE') || t.includes('TIME')) {
    const ms = typeof value === 'number' ? value : Number(value)
    if (!Number.isFinite(ms)) throw new Error(`invalid datetime value: ${String(value)}`)
    return `'${new Date(ms).toISOString()}'`
  }
  if (typeof value === 'number') return String(value)
  if (typeof value === 'bigint') return value.toString()
  if (value instanceof Uint8Array) {
    // No Bytes columns exist in the schema today; fail loudly instead of guessing.
    throw new Error('BLOB values are not supported by the PostgreSQL export')
  }
  return `'${String(value).replaceAll("'", "''")}'`
}

/** INSERT statements for one table's rows. */
export function insertStatements(table: string, columns: Column[], rows: Iterable<Record<string, unknown>>): string[] {
  const columnList = columns.map((column) => `"${column.name}"`).join(', ')
  const statements: string[] = []
  for (const row of rows) {
    const values = columns.map((column) => formatSqlValue(column.type, row[column.name])).join(', ')
    statements.push(`INSERT INTO "${table}" (${columnList}) VALUES (${values});`)
  }
  return statements
}

export interface ExportResult {
  sql: string
  counts: Record<string, number>
}

/** Read every user table of a SQLite file and render it as PostgreSQL SQL. */
export async function exportDatabase(dbFile: string): Promise<ExportResult> {
  // Dynamic so the module stays importable (and its pure helpers testable)
  // outside bun, where bun:sqlite does not exist.
  const { Database } = await import('bun:sqlite')
  const db = new Database(dbFile, { readonly: true })
  try {
    const tables = (
      db
        .query("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
        .all() as Array<{ name: string }>
    ).map((row) => row.name)
    const counts: Record<string, number> = {}
    const lines: string[] = []
    for (const table of tables) {
      const quoted = table.replaceAll('"', '""')
      const columns = (db.query(`PRAGMA table_info("${quoted}")`).all() as Array<{ name: string; type: string }>).map(
        (column) => ({ name: column.name, type: column.type })
      )
      let count = 0
      const statements = insertStatements(
        table,
        columns,
        db.query(`SELECT * FROM "${quoted}"`).iterate() as Iterable<Record<string, unknown>>
      )
      for (const statement of statements) {
        lines.push(statement)
        count++
      }
      counts[table] = count
    }
    return { sql: lines.join('\n') + '\n', counts }
  } finally {
    db.close()
  }
}

/** CLI entry; returns the process exit code. */
export async function run(argv: string[]): Promise<number> {
  const countsFlag = argv.indexOf('--counts')
  const countsFile = countsFlag >= 0 ? argv[countsFlag + 1] : undefined
  const dbFile = argv.find((arg, index) => !arg.startsWith('--') && index !== countsFlag + 1)
  if (!dbFile) {
    console.error('usage: export-to-pg.ts <sqlite-db> [--counts <file.tsv>]')
    return 2
  }
  try {
    const { sql, counts } = await exportDatabase(dbFile)
    process.stdout.write(sql)
    if (countsFile) {
      fs.writeFileSync(countsFile, Object.entries(counts).map(([table, n]) => `${table}\t${n}`).join('\n') + '\n')
    }
    return 0
  } catch (error) {
    console.error(`export-to-pg: ${error instanceof Error ? error.message : String(error)}`)
    return 1
  }
}

if (import.meta.main) process.exit(await run(process.argv.slice(2)))
