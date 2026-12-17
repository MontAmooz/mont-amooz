// PL-10 (D-023) — reading-position contract shared by the reader and the API.
//
// A position is an anchor, not a pixel: the section id (slug of the heading),
// its index, the offset inside the section and the overall percent, plus the
// version it was recorded in. Restoring tries the same section, then the
// nearest section by index, then the percent (never silently back to the top).

export interface ReadingPosition {
  sectionId: string;
  sectionIndex: number;
  offset: number;
  percent: number;
  versionId: string;
  updatedAt: string;
}

export interface SectionAnchor {
  id: string;
  index: number;
  /** Offset from the top of the scroll container, in pixels. */
  top: number;
}

export type RestoreKind = "section" | "nearest" | "percent" | "none";

/** The parts of a position the restore algorithm actually needs. */
export type SavedAnchor = Pick<ReadingPosition, "sectionId" | "sectionIndex" | "offset" | "percent">;

export interface RestoreTarget {
  top: number;
  kind: RestoreKind;
}

const MAX_SECTION_ID = 200;
const MAX_VERSION_ID = 100;

/** Stable heading id: letters/digits kept (Persian included), the rest dashed. */
export function sectionSlug(text: string): string {
  const slug = text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\u200c\u200d]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return slug || "section";
}

/** Validate a client-sent position; null when anything is out of contract. */
export function parseReadingPosition(input: unknown): ReadingPosition | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const value = input as Record<string, unknown>;
  const sectionId = typeof value.sectionId === "string" ? value.sectionId.trim() : "";
  const versionId = typeof value.versionId === "string" ? value.versionId.trim() : "";
  const sectionIndex = value.sectionIndex;
  const offset = value.offset;
  const percent = value.percent;
  if (!sectionId || sectionId.length > MAX_SECTION_ID) return null;
  if (!versionId || versionId.length > MAX_VERSION_ID) return null;
  if (typeof sectionIndex !== "number" || !Number.isInteger(sectionIndex) || sectionIndex < 0 || sectionIndex > 10_000) return null;
  if (typeof offset !== "number" || !Number.isFinite(offset) || offset < 0 || offset > 10_000_000) return null;
  if (typeof percent !== "number" || !Number.isFinite(percent) || percent < 0 || percent > 100) return null;
  return {
    sectionId,
    sectionIndex,
    offset: Math.round(offset),
    percent: Math.round(percent * 10) / 10,
    versionId,
    updatedAt: new Date().toISOString(),
  };
}

/** Read a stored position (JSON text from the database), tolerating garbage. */
export function parseStoredPosition(raw: string | null | undefined): ReadingPosition | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as unknown;
    if (!value || typeof value !== "object") return null;
    const v = value as Record<string, unknown>;
    if (typeof v.sectionId !== "string" || typeof v.percent !== "number") return null;
    return {
      sectionId: v.sectionId,
      sectionIndex: typeof v.sectionIndex === "number" ? v.sectionIndex : 0,
      offset: typeof v.offset === "number" ? v.offset : 0,
      percent: v.percent,
      versionId: typeof v.versionId === "string" ? v.versionId : "",
      updatedAt: typeof v.updatedAt === "string" ? v.updatedAt : "",
    };
  } catch {
    return null;
  }
}

/**
 * D-023 restore algorithm: same section + offset, else the nearest section by
 * index (offset dropped), else the saved percent of the scrollable height.
 */
export function resolveRestoreTarget(
  sections: SectionAnchor[],
  saved: SavedAnchor | null,
  maxTop: number
): RestoreTarget {
  if (!saved || maxTop <= 0) return { top: 0, kind: "none" };
  if (sections.length > 0) {
    const exact = sections.find((section) => section.id === saved.sectionId);
    if (exact) return { top: clamp(exact.top + saved.offset, maxTop), kind: "section" };
    const before = sections.filter((section) => section.index <= saved.sectionIndex);
    const nearest = before.at(-1) ?? sections[0];
    return { top: clamp(nearest.top, maxTop), kind: "nearest" };
  }
  return { top: clamp((maxTop * saved.percent) / 100, maxTop), kind: "percent" };
}

function clamp(top: number, maxTop: number): number {
  return Math.max(0, Math.min(maxTop, Math.round(top)));
}
