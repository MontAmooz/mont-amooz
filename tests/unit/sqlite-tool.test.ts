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

beforeAll(() => {
  fs.writeFileSync(
    initSql,
    `CREATE TABLE note (id INTEGER PRIMARY KEY, body TEXT NOT NULL);
CREATE INDEX note_body ON note(body);
INSERT INTO note (body) VALUES ('first'), ('second');
`
  )
})

afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('sqlite-tool (P42)', () => {
  it('applies a multi-statement SQL script and reports a healthy database', () => {
    const exec = runTool('exec', dbPath, initSql)
    expect(exec.status).toBe(0)
    expect(exec.stderr).toBe('')
    expect(fs.existsSync(dbPath)).toBe(true)

    const integrity = runTool('integrity', dbPath)
    expect(integrity.status).toBe(0)
    expect(integrity.stdout.trim()).toBe('ok')
    expect(readScalar(dbPath, 'SELECT COUNT(*) AS n FROM note')).toBe('2')
  })

  it('backs up a live database and verifies the copy', () => {
    const out = path.join(dir, 'backups', 'app-backup.db')
    const backup = runTool('backup', dbPath, out)
    expect(backup.status).toBe(0)
    expect(fs.existsSync(out)).toBe(true)
    expect(runTool('integrity', out).stdout.trim()).toBe('ok')
    expect(readScalar(out, 'SELECT COUNT(*) AS n FROM note')).toBe('2')
  })

  it('refuses to overwrite an existing backup file', () => {
    const again = runTool('backup', dbPath, path.join(dir, 'backups', 'app-backup.db'))
    expect(again.status).toBe(1)
    expect(again.stderr).toContain('output already exists')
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
