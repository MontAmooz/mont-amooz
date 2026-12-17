// PL-14 (PD-0001 §7.7/§8, D-009) — version-aware reader cache.
//
// Live pamphlet content is always fetched network-first. The cached copy is
// only an offline fallback and is always labelled with its version and age; it
// is never presented as the latest version. A cached entry older than the
// retention window is dropped on read.
import { faNumber, faRelative } from "./format";

export interface CachedReading {
  versionId: string;
  versionNumber: number;
  title: string;
  content: string;
  savedAt: string;
}

export interface CacheStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const PREFIX = "ma.reader-cache.";
const MAX_AGE_MS = 30 * 24 * 3600 * 1000;

export function readReadingCache(pamphletId: string, storage: CacheStorage): CachedReading | null {
  try {
    const raw = storage.getItem(PREFIX + pamphletId);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<CachedReading>;
    if (
      typeof value.versionId !== "string" ||
      typeof value.versionNumber !== "number" ||
      typeof value.content !== "string" ||
      typeof value.savedAt !== "string" ||
      Date.now() - Date.parse(value.savedAt) > MAX_AGE_MS
    ) {
      storage.removeItem(PREFIX + pamphletId);
      return null;
    }
    return {
      versionId: value.versionId,
      versionNumber: value.versionNumber,
      title: typeof value.title === "string" ? value.title : "",
      content: value.content,
      savedAt: value.savedAt,
    };
  } catch {
    return null;
  }
}

export function writeReadingCache(
  pamphletId: string,
  entry: Omit<CachedReading, "savedAt">,
  storage: CacheStorage
): void {
  try {
    storage.setItem(PREFIX + pamphletId, JSON.stringify({ ...entry, savedAt: new Date().toISOString() }));
  } catch {
    /* quota exceeded or storage disabled: the reader keeps working online */
  }
}

/** Explicit offline label. Never says «آخرین نسخه». */
export function cacheLabel(entry: CachedReading): string {
  return `آفلاین · نسخهٔ ${faNumber(entry.versionNumber)} · ذخیره ${faRelative(entry.savedAt)}`;
}
