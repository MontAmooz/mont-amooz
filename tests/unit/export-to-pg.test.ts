// P49: the SQLite -> PostgreSQL data export. Pure value mapping is imported
// directly; the CLI path spawns bun (bun:sqlite is only guaranteed there).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { formatSqlValue, insertStatements } from '../../scripts/export-to-pg'

const ROOT = process.cwd()
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oeg-p49-export-'))

afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('export-to-pg value mapping (P49)', () => {
  it('maps null, booleans and numbers', () => {
    expect(formatSqlValue('TEXT', null)).toBe('NULL')
    expect(formatSqlValue('BOOLEAN', 1)).toBe('TRUE')
    expect(formatSqlValue('BOOLEAN', 0)).toBe('FALSE')
    expect(formatSqlValue('INTEGER', 42)).toBe('42')
    expect(formatSqlValue('REAL', 1.5)).toBe('1.5')
  })

  it('maps SQLite millisecond datetimes to UTC timestamps', () => {
    const ms = 1787173393724
    expect(formatSqlValue('DATETIME', ms)).toBe(`'${new Date(ms).toISOString()}'`)
    expect(() => formatSqlValue('DATETIME', 'not-a-date')).toThrow('invalid datetime')
  })

  it('quotes strings and doubles single quotes', () => {
    expect(formatSqlValue('TEXT', "O'Brien")).toBe("'O''Brien'")
    expect(formatSqlValue('TEXT', 'خط اول\nخط دوم')).toBe("'خط اول\nخط دوم'")
  })

  it('refuses BLOB values instead of guessing', () => {
    expect(() => formatSqlValue('BLOB', new Uint8Array([1, 2]))).toThrow('BLOB values are not supported')
  })

  it('renders INSERT statements with the column order of the table', () => {
    const statements = insertStatements(
      'User',
      [
        { name: 'id', type: 'TEXT' },
        { name: 'isAdmin', type: 'BOOLEAN' },
      ],
      [{ id: 'u1', isAdmin: 1 }, { id: 'u2', isAdmin: 0 }]
    )
    expect(statements).toEqual([
      `INSERT INTO "User" ("id", "isAdmin") VALUES ('u1', TRUE);`,
      `INSERT INTO "User" ("id", "isAdmin") VALUES ('u2', FALSE);`,
    ])
  })
})

describe('export-to-pg CLI (P49)', () => {
  let dbPath: string
  beforeAll(() => {
    dbPath = path.join(dir, 'fixture.db')
    const initSql = path.join(dir, 'init.sql')
    fs.writeFileSync(
      initSql,
      `CREATE TABLE "User" (id TEXT PRIMARY KEY, isAdmin BOOLEAN NOT NULL, createdAt DATETIME NOT NULL, name TEXT);
INSERT INTO "User" VALUES ('u1', 1, 1787173393724, 'O''Brien');
CREATE TABLE "Empty" (id TEXT PRIMARY KEY);
`
    )
    const exec = spawnSync('bun', [path.join(ROOT, 'scripts', 'sqlite-tool.ts'), 'exec', dbPath, initSql], { encoding: 'utf8' })
    expect(exec.status).toBe(0)
  })

  it('exports every table and writes the row counts', () => {
    const countsFile = path.join(dir, 'counts.tsv')
    const result = spawnSync('bun', [path.join(ROOT, 'scripts', 'export-to-pg.ts'), dbPath, '--counts', countsFile], {
      encoding: 'utf8',
    })
    expect(result.status).toBe(0)
    expect(result.stdout).toContain(`INSERT INTO "User" ("id", "isAdmin", "createdAt", "name") VALUES ('u1', TRUE, '${new Date(1787173393724).toISOString()}', 'O''Brien');`)
    expect(result.stdout).not.toContain('INSERT INTO "Empty"')
    expect(fs.readFileSync(countsFile, 'utf8')).toBe('Empty\t0\nUser\t1\n')
  })
})
