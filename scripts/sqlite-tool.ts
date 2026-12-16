/// <reference types="bun-types" />
// SQLite operations for the runtime image and the ops scripts, backed by
// bun:sqlite so the image needs neither the sqlite3 CLI nor a Debian package.
//
//   bun scripts/sqlite-tool.ts exec <db-file> <sql-file>    apply a SQL script
//   bun scripts/sqlite-tool.ts backup <db-file> <out-file>  online backup + verify
//   bun scripts/sqlite-tool.ts integrity <db-file>          PRAGMA integrity_check
//
// Exit codes: 0 success, 1 operation failed, 2 usage error.
import { Database } from 'bun:sqlite'
import fs from 'node:fs'
import path from 'node:path'

function quoteSqlString(value: string): string {
  return `'${value.replaceAll("'", "''")}'`
}

/** PRAGMA integrity_check result: "ok" or the reported problems. */
export function integrityCheck(dbFile: string): string {
  try {
    const db = new Database(dbFile, { readonly: true })
    try {
      const rows = db.query('PRAGMA integrity_check').all() as Array<Record<string, string>>
      return rows.map((row) => Object.values(row)[0]).join('; ')
    } finally {
      db.close()
    }
  } catch (error) {
    return `error: ${error instanceof Error ? error.message : String(error)}`
  }
}

// True when the script has at least one statement outside comments. String
// literals that look like comments only make this more permissive, never skip SQL.
function hasSqlStatements(sql: string): boolean {
  const code = sql.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '')
  return code.trim() !== ''
}

/** Apply a multi-statement SQL script, creating the database when missing. */
export function execSqlFile(dbFile: string, sqlFile: string): void {
  const sql = fs.readFileSync(sqlFile, 'utf8')
  // An empty or comment-only script (e.g. an init file with nothing to do) is
  // a no-op: bun:sqlite rejects it with "SQL string mustn't be blank".
  if (!hasSqlStatements(sql)) return
  fs.mkdirSync(path.dirname(dbFile), { recursive: true })
  const db = new Database(dbFile)
  try {
    db.exec(sql)
  } finally {
    db.close()
  }
}

/**
 * Online backup of a live database. bun:sqlite does not expose sqlite3_backup,
 * so this uses VACUUM INTO: an atomic, WAL-safe snapshot written to a new file.
 */
export function backupDatabase(dbFile: string, outFile: string): void {
  if (!fs.existsSync(dbFile)) throw new Error(`database not found: ${dbFile}`)
  if (fs.existsSync(outFile)) throw new Error(`output already exists: ${outFile}`)
  fs.mkdirSync(path.dirname(outFile), { recursive: true })
  const db = new Database(dbFile)
  try {
    db.exec(`VACUUM INTO ${quoteSqlString(outFile)}`)
  } finally {
    db.close()
  }
  const result = integrityCheck(outFile)
  if (result !== 'ok') {
    fs.rmSync(outFile, { force: true })
    throw new Error(`backup failed integrity check: ${result}`)
  }
}

function usage(): number {
  console.error('usage: sqlite-tool.ts exec <db-file> <sql-file>')
  console.error('       sqlite-tool.ts backup <db-file> <out-file>')
  console.error('       sqlite-tool.ts integrity <db-file>')
  return 2
}

/** CLI entry; returns the process exit code. */
export function run(argv: string[]): number {
  const [command, ...args] = argv
  try {
    switch (command) {
      case 'exec':
        if (args.length !== 2) return usage()
        execSqlFile(args[0], args[1])
        return 0
      case 'backup':
        if (args.length !== 2) return usage()
        backupDatabase(args[0], args[1])
        return 0
      case 'integrity': {
        if (args.length !== 1) return usage()
        const result = integrityCheck(args[0])
        console.log(result)
        return result === 'ok' ? 0 : 1
      }
      default:
        return usage()
    }
  } catch (error) {
    console.error(`sqlite-tool: ${error instanceof Error ? error.message : String(error)}`)
    return 1
  }
}

if (import.meta.main) process.exit(run(process.argv.slice(2)))
