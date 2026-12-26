"use client";

// مُنت‌آموز — PL-10 (D-023): reading-position persistence for the pamphlet
// reader. Heading slugs are the stable section ids; the position is saved to
// localStorage on every device and, for library members, to the server
// (LibraryEntry.lastPosition). Restore order: same section + offset, nearest
// section by index, then percent — with an explicit message, never silently
// back to the top.

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import {
  parseStoredPosition,
  resolveRestoreTarget,
  sectionSlug,
  type ReadingPosition,
  type SectionAnchor,
} from "@/lib/reading-position";
import { MarkdownViewer } from "./markdown-viewer";
import { useEduStore } from "./store";
import { getReaderTools } from "@/lib/reader-tools";

const SAVE_DEBOUNCE_MS = 800;

function localKey(pamphletId: string): string {
  return `ma.reader.${pamphletId}`;
}

function readLocal(pamphletId: string): ReadingPosition | null {
  try {
    return parseStoredPosition(window.localStorage.getItem(localKey(pamphletId)));
  } catch {
    return null;
  }
}

function writeLocal(pamphletId: string, position: ReadingPosition): void {
  try {
    window.localStorage.setItem(localKey(pamphletId), JSON.stringify(position));
  } catch {
    /* storage full or disabled: the server copy still runs for members */
  }
}

export function ReadingContent({
  pamphletId,
  versionId,
  versionNumber,
  content,
}: {
  pamphletId: string;
  versionId: string;
  versionNumber: number;
  content: string;
}) {
  const user = useEduStore((s) => s.user);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inLibraryRef = useRef(false);
  const userScrolledRef = useRef(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [position, setPosition] = useState<ReadingPosition | null>(null);
  const percent = position?.percent ?? 0;

  // Section anchors from the rendered headings (ids assigned once per content).
  function collectSections(): SectionAnchor[] {
    const container = containerRef.current;
    if (!container) return [];
    const headings = Array.from(container.querySelectorAll("h1,h2,h3,h4,h5,h6")) as HTMLElement[];
    const used = new Map<string, number>();
    headings.forEach((heading, index) => {
      const base = sectionSlug(heading.textContent ?? "");
      const seen = used.get(base) ?? 0;
      used.set(base, seen + 1);
      heading.id = seen === 0 ? base : `${base}-${seen}`;
      heading.dataset.sectionIndex = String(index);
    });
    return headings.map((heading, index) => ({
      id: heading.id,
      index,
      top: heading.getBoundingClientRect().top + window.scrollY,
    }));
  }

  function maxScrollTop(): number {
    return Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  }

  function currentPosition(sections: SectionAnchor[]): ReadingPosition {
    const y = window.scrollY;
    const maxTop = maxScrollTop();
    const current =
      [...sections].reverse().find((section) => section.top <= y + 120) ?? sections[0] ?? null;
    return {
      sectionId: current?.id ?? "top",
      sectionIndex: current?.index ?? 0,
      offset: current ? Math.max(0, Math.round(y - current.top)) : Math.round(y),
      percent: maxTop > 0 ? Math.round((y / maxTop) * 1000) / 10 : 0,
      versionId,
      updatedAt: new Date().toISOString(),
    };
  }

  function restore(saved: ReadingPosition | null): void {
    const sections = collectSections();
    const target = resolveRestoreTarget(sections, saved, maxScrollTop());
    if (target.kind === "none") return;
    window.scrollTo({ top: target.top });
    setPosition(saved);
    if (target.kind === "nearest") {
      setNotice("بخش قبلی در نسخهٔ تازه پیدا نشد؛ نزدیک‌ترین بخش باز شد. پیشرفت شما پاک نشده است.");
    } else if (target.kind === "percent") {
      setNotice("بخش قبلی پیدا نشد؛ با همان نسبت قبلی ادامه دادید. پیشرفت شما پاک نشده است.");
    }
  }

  // Restore once: local copy first (works offline and for guests), then the
  // server copy if it belongs to this reader and is newer.
  useEffect(() => {
    if (!content) return;
    const local = readLocal(pamphletId);
    // Restore after the first paint: the section offsets come from the DOM.
    const frame = local ? requestAnimationFrame(() => restore(local)) : undefined;
    if (!user) return () => {
      if (frame) cancelAnimationFrame(frame);
    };
    let alive = true;
    // ADR-0024: a readable pamphlet without a library entry answers 200 { entry: null }.
    void api<{ entry: { position: ReadingPosition | null } | null }>(`/library/${pamphletId}`)
      .then(({ entry }) => {
        if (!alive || userScrolledRef.current || !entry) return;
        inLibraryRef.current = true;
        const server = entry.position;
        if (server && (!local || server.updatedAt > local.updatedAt)) {
          writeLocal(pamphletId, server);
          restore(server);
        }
      })
      .catch(() => undefined); // hidden/unreadable: local-only reader
    return () => {
      alive = false;
      if (frame) cancelAnimationFrame(frame);
    };
  }, [pamphletId, content, user?.id]);

  // Save on scroll (debounced) and on unmount.
  useEffect(() => {
    if (!content) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let latest: ReadingPosition | null = null;

    const save = () => {
      const sections = collectSections();
      const position = currentPosition(sections);
      latest = position;
      setPosition(position);
      writeLocal(pamphletId, position);
      if (inLibraryRef.current) {
        void api(`/library/${pamphletId}`, { method: "PATCH", json: { position } }).catch(() => undefined);
      }
    };
    const onScroll = () => {
      userScrolledRef.current = true;
      setNotice(null);
      if (timer) clearTimeout(timer);
      timer = setTimeout(save, SAVE_DEBOUNCE_MS);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      // A pending debounce must not be lost when the effect re-runs (a content
      // re-render did exactly that in CI): flush the current position now,
      // without touching state after unmount.
      const pending = timer !== undefined ? currentPosition(collectSections()) : latest;
      if (timer) clearTimeout(timer);
      if (pending) {
        writeLocal(pamphletId, pending);
        if (inLibraryRef.current) {
          void api(`/library/${pamphletId}`, { method: "PATCH", json: { position: pending } }).catch(() => undefined);
        }
      }
    };
  }, [pamphletId, versionId, content]);

  return (
    <div>
      {/* reading progress (D-009: a thin progress line, no extra chrome) */}
      <div
        className="fixed inset-x-0 top-16 z-40 h-1 bg-primary transition-[width] duration-150"
        style={{ width: `${percent}%` }}
        role="progressbar"
        aria-label="پیشرفت مطالعه"
        aria-valuenow={Math.round(percent)}
        aria-valuemin={0}
        aria-valuemax={100}
      />
      {notice && (
        <div role="status" className="mb-4 border-2 border-gold bg-gold/10 p-3 text-sm font-medium text-[#7a5c1e]">
          {notice}
        </div>
      )}
      <div ref={containerRef}>
        <MarkdownViewer content={content} />
      </div>
      {/* PL-16: the single mount point for future reader tools (none ship in the MVP). */}
      {getReaderTools().map((tool) => (
        <section key={tool.id} aria-label={tool.title} className="mt-6">
          {tool.mount({ pamphletId, versionId, versionNumber, content, position })}
        </section>
      ))}
    </div>
  );
}
