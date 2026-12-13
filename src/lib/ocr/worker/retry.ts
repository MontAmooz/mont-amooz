// P31.3 — retry backoff and SQLite busy handling (design §3.6, §3.8).
// Backoff is the documented formula 30s · 2^(attempts-1), capped at 10 min;
// attempts is incremented at claim time, so the first failure already has
// attempts = 1 and waits 30s.
import { OCR_RETRY_BASE_MS, OCR_RETRY_MAX_MS } from "../constants";

export function retryBackoffMs(
  attempts: number,
  opts: { baseMs?: number; maxMs?: number } = {}
): number {
  const base = opts.baseMs ?? OCR_RETRY_BASE_MS;
  const max = opts.maxMs ?? OCR_RETRY_MAX_MS;
  const exponent = Math.max(0, Math.min(10, attempts - 1));
  return Math.min(max, base * 2 ** exponent);
}

/** Why a worker-side retry was refused (mirrors the API's 409 codes). */
export type OcrRetryBlockedCode = "JOB_ACTIVE" | "DRAFT_EDITED" | "DRAFT_APPLIED";

/** Thrown inside the retry transaction; the tentative requeue rolls back. */
export class OcrRetryBlockedError extends Error {
  constructor(
    public readonly code: OcrRetryBlockedCode,
    public readonly activeJobId: string | null
  ) {
    super(`OCR retry blocked: ${code}${activeJobId ? ` (active job ${activeJobId})` : ""}`);
    this.name = "OcrRetryBlockedError";
  }
}

/** Prisma write conflicts and raw SQLite lock errors are the same class here. */
export function isSqliteBusyError(e: unknown): boolean {
  if (!e || typeof e !== "object") return false;
  const code = (e as { code?: unknown }).code;
  if (code === "P2034") return true;
  const message =
    e instanceof Error ? e.message : String((e as { message?: unknown }).message ?? "");
  return /SQLITE_BUSY|database is locked|database table is locked/i.test(message);
}

export const SQLITE_BUSY_RETRIES = 3;

/** Bounded retry around a short write; never used around an engine call. */
export async function withBusyRetry<T>(
  fn: () => Promise<T>,
  opts: { retries?: number; baseMs?: number } = {}
): Promise<T> {
  const retries = opts.retries ?? SQLITE_BUSY_RETRIES;
  const baseMs = opts.baseMs ?? 25;
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (!isSqliteBusyError(e) || attempt === retries) throw e;
      lastError = e;
      await new Promise((resolve) =>
        setTimeout(resolve, baseMs * 2 ** attempt + Math.floor(Math.random() * 25))
      );
    }
  }
  throw lastError;
}
