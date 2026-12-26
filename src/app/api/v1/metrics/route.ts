// GET /api/v1/metrics — internal base metrics (P96, ADR-0025).
// Unauthenticated like /api/v1/health: uptime, request/5xx counters, latency
// summary since process start, and OCR queue depth. Cache-Control: no-store;
// no PII. The P52 edge guard still applies (unlike /health) — callers poll it
// at monitoring intervals, far below the 600 req/10 s default.
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logger } from "@/lib/server/logger";
import {
  currentMetrics,
  ocrQueueDepth,
  type OcrQueueDepth,
} from "@/lib/server/metrics";

export const dynamic = "force-dynamic";

// Managed metrics must never be cached by an intermediary.
const NO_STORE = { "Cache-Control": "no-store" };

async function readOcrQueue(): Promise<OcrQueueDepth | null> {
  try {
    const rows = await db.ocrJob.groupBy({
      by: ["status"],
      _count: { _all: true },
    });
    return ocrQueueDepth(rows.map((r) => ({ status: r.status, count: r._count._all })));
  } catch (e) {
    logger.error("metrics.ocr_query_failed", {
      error: e instanceof Error ? e.message : String(e),
    });
    return null;
  }
}

export async function GET() {
  const ocr = await readOcrQueue();
  if (!ocr) {
    return NextResponse.json({ ok: false, db: "down" }, { status: 503, headers: NO_STORE });
  }
  return NextResponse.json(currentMetrics(Math.floor(process.uptime()), ocr), {
    headers: NO_STORE,
  });
}
