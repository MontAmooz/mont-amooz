// P46: the restore drill proves that the newest backup restores into an
// identical database. The test spawns the real scripts (bash + bun), the same
// contract the ops runbook uses inside the app container.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const ROOT = process.cwd()
const DRILL = path.join(ROOT, 'scripts', 'restore-drill.sh')
const BACKUP = path.join(ROOT, 'scripts', 'backup-db.sh')
const TOOL = path.join(ROOT, 'scripts', 'sqlite-tool.ts')

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oeg-p46-drill-'))
const dbPath = path.join(dir, 'app.db')
const initSql = path.join(dir, 'init.sql')
const backupDir = path.join(dir, 'backups')

function run(cmd: string, args: string[]) {
  const result = spawnSync(cmd, args, { encoding: 'utf8' })
  return { status: result.status ?? -1, stdout: result.stdout, stderr: result.stderr }
}

beforeAll(() => {
  fs.writeFileSync(
    initSql,
    `CREATE TABLE note (id INTEGER PRIMARY KEY, body TEXT NOT NULL);
CREATE TABLE tag (id INTEGER PRIMARY KEY, label TEXT NOT NULL);
INSERT INTO note (body) VALUES ('first'), ('second');
INSERT INTO tag (label) VALUES ('math');
`
  )
  expect(run('bun', [TOOL, 'exec', dbPath, initSql]).status).toBe(0)
  expect(run('bash', [BACKUP, dbPath, backupDir]).status).toBe(0)
})

afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('restore drill (P46)', () => {
  it('restores the newest backup into an identical database', () => {
    const drill = run('bash', [DRILL, dbPath, backupDir])
    expect(drill.status).toBe(0)
    expect(drill.stdout).toContain('DRILL OK')
    expect(drill.stdout).toContain('2 tables, 3 rows')
    // The drill is read-only for the live data: a restore into the real path
    // would have moved the database aside with this suffix.
    expect(fs.readdirSync(dir).filter((name) => name.includes('before-restore'))).toEqual([])
  })

  it('fails when the backup directory has no backup', () => {
    const emptyDir = path.join(dir, 'empty-backups')
    fs.mkdirSync(emptyDir)
    const drill = run('bash', [DRILL, dbPath, emptyDir])
    expect(drill.status).toBe(1)
    expect(drill.stderr).toContain('no backup found')
  })

  it('fails when the newest backup is corrupt', () => {
    const corruptDir = path.join(dir, 'corrupt-backups')
    fs.mkdirSync(corruptDir)
    fs.writeFileSync(path.join(corruptDir, 'montamooz-20260101-000000.db'), 'not a database')
    const drill = run('bash', [DRILL, dbPath, corruptDir])
    expect(drill.status).toBe(1)
    expect(drill.stderr).toContain('backup is corrupt')
  })
})
