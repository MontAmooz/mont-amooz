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
// PL-09: the explicit "keep for offline" copy is separate from the automatic
// fallback - saving it is a user decision and page loads never overwrite it.
const OFFLINE_PREFIX = "ma.reader-offline.";
const PDF_PREFIX = "ma.pdf-downloaded.";
const MAX_AGE_MS = 30 * 24 * 3600 * 1000;

export function readReadingCache(pamphletId: string, storage: CacheStorage): CachedReading | null {
  return readEntry(PREFIX + pamphletId, storage);
}

function readEntry(key: string, storage: CacheStorage): CachedReading | null {
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<CachedReading>;
    if (
      typeof value.versionId !== "string" ||
      typeof value.versionNumber !== "number" ||
      typeof value.content !== "string" ||
      typeof value.savedAt !== "string" ||
      Date.now() - Date.parse(value.savedAt) > MAX_AGE_MS
    ) {
      storage.removeItem(key);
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
  writeEntry(PREFIX + pamphletId, entry, storage);
}

function writeEntry(key: string, entry: Omit<CachedReading, "savedAt">, storage: CacheStorage): void {
  try {
    storage.setItem(key, JSON.stringify({ ...entry, savedAt: new Date().toISOString() }));
  } catch {
    /* quota exceeded or storage disabled: the reader keeps working online */
  }
}

// ---------- PL-09: explicit interactive offline copy ----------

export function readOfflineCopy(pamphletId: string, storage: CacheStorage): CachedReading | null {
  return readEntry(OFFLINE_PREFIX + pamphletId, storage);
}

export function saveOfflineCopy(
  pamphletId: string,
  entry: Omit<CachedReading, "savedAt">,
  storage: CacheStorage
): void {
  writeEntry(OFFLINE_PREFIX + pamphletId, entry, storage);
}

export function removeOfflineCopy(pamphletId: string, storage: CacheStorage): void {
  try {
    storage.removeItem(OFFLINE_PREFIX + pamphletId);
  } catch {
    /* storage disabled */
  }
}

// ---------- PL-09 / P93.10: download records (device-side only, §7.8 option a) ----------
// Tracks attachments and generated exports (PDF/HTML) built from pamphlet
// content. Records live only in this device's localStorage; the server never
// knows about them. Labels always say the file was downloaded here and carry
// its version — never «آخرین نسخه».

export interface DownloadedPdf {
  attachmentId: string;
  fileName: string;
  versionNumber: number | null;
  downloadedAt: string;
}

export type ExportDownloadTarget = "pdf" | "html";

/** Storage key used for a generated export download record. */
export function exportDownloadId(target: ExportDownloadTarget): string {
  return `export:${target}`;
}

/** Record that this device downloaded an attachment (the server never knows). */
export function recordPdfDownload(
  pamphletId: string,
  record: Omit<DownloadedPdf, "downloadedAt">,
  storage: CacheStorage
): void {
  const all = readPdfDownloads(pamphletId, storage);
  all[record.attachmentId] = { ...record, downloadedAt: new Date().toISOString() };
  try {
    storage.setItem(PDF_PREFIX + pamphletId, JSON.stringify(all));
  } catch {
    /* storage disabled: no label, the download itself still works */
  }
}

export function readPdfDownloads(pamphletId: string, storage: CacheStorage): Record<string, DownloadedPdf> {
  try {
    const raw = storage.getItem(PDF_PREFIX + pamphletId);
    if (!raw) return {};
    const value = JSON.parse(raw) as Record<string, DownloadedPdf>;
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}

/**
 * Remove one device-side download record. The whole storage key is deleted
 * with the last record so no stale hash remains on the device.
 */
export function removePdfDownload(
  pamphletId: string,
  recordId: string,
  storage: CacheStorage
): void {
  const all = readPdfDownloads(pamphletId, storage);
  if (!(recordId in all)) return;
  delete all[recordId];
  try {
    if (Object.keys(all).length === 0) storage.removeItem(PDF_PREFIX + pamphletId);
    else storage.setItem(PDF_PREFIX + pamphletId, JSON.stringify(all));
  } catch {
    /* storage disabled */
  }
}

/** Remove every download record for this pamphlet from the device. */
export function clearPdfDownloads(pamphletId: string, storage: CacheStorage): void {
  try {
    storage.removeItem(PDF_PREFIX + pamphletId);
  } catch {
    /* storage disabled */
  }
}

/**
 * Label for a downloaded file. Never calls the download latest: when the online
 * version moved on, it says so explicitly (AC-6/V5).
 */
export function pdfDownloadLabel(record: DownloadedPdf, onlineVersionNumber: number | null): string {
  const version = record.versionNumber === null ? "نسخهٔ نامشخص" : `نسخهٔ ${faNumber(record.versionNumber)}`;
  const stale =
    onlineVersionNumber !== null &&
    record.versionNumber !== null &&
    record.versionNumber < onlineVersionNumber;
  const when = faRelative(record.downloadedAt);
  return `فایل دانلودشده در این دستگاه · ${version} · ${when}${stale ? ` · نسخهٔ آنلاین ${faNumber(onlineVersionNumber)} است` : ""}`;
}

/** Label for a generated export (PDF/HTML) downloaded on this device. */
export function generatedDownloadLabel(
  record: DownloadedPdf,
  onlineVersionNumber: number | null
): string {
  const target: ExportDownloadTarget | null =
    record.attachmentId === exportDownloadId("pdf")
      ? "pdf"
      : record.attachmentId === exportDownloadId("html")
        ? "html"
        : null;
  const prefix = target ? `${target === "pdf" ? "PDF" : "HTML"} · ` : "";
  return `${prefix}${pdfDownloadLabel(record, onlineVersionNumber)}`;
}

/** Explicit offline label. Never says «آخرین نسخه». */
export function cacheLabel(entry: CachedReading): string {
  return `آفلاین · نسخهٔ ${faNumber(entry.versionNumber)} · ذخیره ${faRelative(entry.savedAt)}`;
}
