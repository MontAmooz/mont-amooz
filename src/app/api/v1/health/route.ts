// GET /api/v1/health — unauthenticated readiness probe (deploy probes hit it every 60s).
// Cheap by design: one DB round-trip with a short timeout, no auth, no rate limit.
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logger } from "@/lib/server/logger";
import pkg from "../../../../../package.json";

export const dynamic = "force-dynamic";

const DB_TIMEOUT_MS = 2000;
// Probes must never be cached by an intermediary, even if `force-dynamic` is ever dropped.
const NO_STORE = { "Cache-Control": "no-store" };

async function checkDb(): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      db.$queryRaw`SELECT 1`,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("db timeout")), DB_TIMEOUT_MS);
      }),
    ]);
    return true;
  } catch (e) {
    logger.error("health.db_unreachable", {
      error: e instanceof Error ? e.message : String(e),
    });
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function GET() {
  if (!(await checkDb())) {
    return NextResponse.json({ ok: false, db: "down" }, { status: 503, headers: NO_STORE });
  }
  return NextResponse.json(
    {
      ok: true,
      db: "up",
      version: pkg.version,
      uptimeSec: Math.floor(process.uptime()),
    },
    { headers: NO_STORE }
  );
}
