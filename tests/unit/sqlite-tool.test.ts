// P42: scripts/sqlite-tool.ts replaces the sqlite3 CLI in the runtime image
// and the ops scripts. The tests spawn the real CLI with bun, the same
// contract the Dockerfile entrypoint and backup/restore use.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const TOOL = path.join(process.cwd(), 'scripts', 'sqlite-tool.ts')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oeg-p42-sqlite-'))
const dbPath = path.join(dir, 'app.db')
const initSql = path.join(dir, 'init.sql')
const backupDir = path.join(dir, 'backups')
const backupPath = path.join(backupDir, 'app-backup.db')
const noteBodies = "SELECT group_concat(body, '|') FROM (SELECT body FROM note ORDER BY id)"

function runTool(...args: string[]): { status: number; stdout: string; stderr: string } {
  const result = spawnSync('bun', [TOOL, ...args], { encoding: 'utf8' })
  return { status: result.status ?? -1, stdout: result.stdout, stderr: result.stderr }
}

// bun:sqlite is only guaranteed under bun, not under the vitest worker.
function readScalar(file: string, sql: string): string {
  const script = `import { Database } from "bun:sqlite";
const db = new Database(process.env.P42_DB, { readonly: true });
try { console.log(String(Object.values(db.query(process.env.P42_SQL).get() ?? {})[0] ?? "")); } finally { db.close(); }`
  const result = spawnSync('bun', ['-e', script], {
    encoding: 'utf8',
    env: { ...process.env, P42_DB: file, P42_SQL: sql },
  })
  expect(result.status).toBe(0)
  return result.stdout.trim()
}

let initResult: { status: number; stdout: string; stderr: string }

// The database is created here, not in the first test, so every test below
// also runs standalone (vitest -t "<name>").
beforeAll(() => {
  fs.writeFileSync(
    initSql,
    `CREATE TABLE note (id INTEGER PRIMARY KEY, body TEXT NOT NULL);
CREATE INDEX note_body ON note(body);
INSERT INTO note (body) VALUES ('first'), ('second');
`
  )
  initResult = runTool('exec', dbPath, initSql)
})

afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('sqlite-tool (P42)', () => {
  it('applies a multi-statement SQL script and reports a healthy database', () => {
    expect(initResult.status).toBe(0)
    expect(initResult.stderr).toBe('')
    expect(fs.existsSync(dbPath)).toBe(true)

    const integrity = runTool('integrity', dbPath)
    expect(integrity.status).toBe(0)
    expect(integrity.stdout.trim()).toBe('ok')
    expect(readScalar(dbPath, 'SELECT COUNT(*) AS n FROM note')).toBe('2')
    expect(readScalar(dbPath, noteBodies)).toBe('first|second')
  })

  it('treats an empty or comment-only SQL file as a no-op', () => {
    const noopDb = path.join(dir, 'noop.db')
    const emptySql = path.join(dir, 'empty.sql')
    const commentSql = path.join(dir, 'comment-only.sql')
    fs.writeFileSync(emptySql, '')
    fs.writeFileSync(commentSql, '-- nothing to apply\n/* still nothing */\n')
    for (const sqlFile of [emptySql, commentSql]) {
      const result = runTool('exec', noopDb, sqlFile)
      expect(result.status).toBe(0)
      expect(result.stderr).toBe('')
    }
  })

  it('backs up a live database and verifies the copy', () => {
    const backup = runTool('backup', dbPath, backupPath)
    expect(backup.status).toBe(0)
    expect(fs.existsSync(backupPath)).toBe(true)
    expect(runTool('integrity', backupPath).stdout.trim()).toBe('ok')
    expect(readScalar(backupPath, 'SELECT COUNT(*) AS n FROM note')).toBe('2')
    expect(readScalar(backupPath, noteBodies)).toBe('first|second')
  })

  it('refuses to overwrite an existing backup file', () => {
    fs.mkdirSync(backupDir, { recursive: true })
    fs.writeFileSync(backupPath, 'occupied')
    const again = runTool('backup', dbPath, backupPath)
    expect(again.status).toBe(1)
    expect(again.stderr).toContain('output already exists')
  })

  it('compares a database with its backup and detects later writes', () => {
    const compareBackup = path.join(dir, 'compare-backup.db')
    expect(runTool('backup', dbPath, compareBackup).status).toBe(0)

    const same = runTool('compare', dbPath, compareBackup)
    expect(same.status).toBe(0)
    expect(same.stdout.trim()).toBe('identical (1 tables, 2 rows)')

    // A write after the backup must be reported, not silently accepted.
    const addSql = path.join(dir, 'add.sql')
    fs.writeFileSync(addSql, "INSERT INTO note (body) VALUES ('third');\n")
    expect(runTool('exec', dbPath, addSql).status).toBe(0)
    const differs = runTool('compare', dbPath, compareBackup)
    expect(differs.status).toBe(1)
    expect(differs.stdout).toContain('row count differs for note: 3 != 2')
  })

  it('fails on a corrupt database file', () => {
    const corrupt = path.join(dir, 'corrupt.db')
    fs.writeFileSync(corrupt, Buffer.from('this is not a sqlite database'))
    const integrity = runTool('integrity', corrupt)
    expect(integrity.status).toBe(1)
    expect(integrity.stdout.trim()).not.toBe('ok')
    expect(runTool('backup', corrupt, path.join(dir, 'corrupt-backup.db')).status).toBe(1)
  })

  it('fails with a usage error when arguments are missing or unknown', () => {
    expect(runTool('exec').status).toBe(2)
    expect(runTool('nope').status).toBe(2)
  })
})
