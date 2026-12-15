import { PrismaClient } from '@prisma/client'
import { logger } from '@/lib/server/logger'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
  prismaReady: Promise<void> | undefined
}

/** SQLite's busy timeout, in seconds. Prisma's SQLite connector maps the
 * `socket_timeout` URL parameter to `busy_timeout` (ms) on every connection it
 * opens, so this survives a multi-connection pool; a one-off PRAGMA would only
 * reach the connection that ran it. */
const SQLITE_BUSY_TIMEOUT_SECONDS = 5

/** Add the busy timeout to a SQLite URL without touching params already set. */
export function withSqliteBusyTimeout(url: string | undefined): string | undefined {
  if (!url?.startsWith('file:')) return url
  if (/([?&])socket_timeout=/.test(url)) return url
  return `${url}${url.includes('?') ? '&' : '?'}socket_timeout=${SQLITE_BUSY_TIMEOUT_SECONDS}`
}

/** WAL is persistent in the database file; busy_timeout is per connection and
 * comes from the URL above. Fail soft: a read-only database (tests, a bad
 * mount) must not take the app down. */
async function initSqlite(client: PrismaClient): Promise<void> {
  if (!process.env.DATABASE_URL?.startsWith('file:')) return
  for (const pragma of ['journal_mode=WAL', `busy_timeout=${SQLITE_BUSY_TIMEOUT_SECONDS * 1000}`]) {
    try {
      await client.$queryRawUnsafe(`PRAGMA ${pragma}`)
    } catch (error) {
      logger.warn('db.sqlite_pragma_failed', { pragma, error })
    }
  }
}

const datasourceUrl = withSqliteBusyTimeout(process.env.DATABASE_URL)

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    ...(datasourceUrl ? { datasourceUrl } : {}),
    log: ['error'],
  })

export const dbReady: Promise<void> = globalForPrisma.prismaReady ?? initSqlite(db)

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = db
  globalForPrisma.prismaReady = dbReady
}
