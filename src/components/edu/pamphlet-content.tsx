"use client";

// مُنت‌آموز — format-aware pamphlet content renderer (ADR-0023, P93.4/P93.6/P93.7).
// Markdown uses the full safe viewer; HTML displays the server-sanitized
// document inside a sandboxed iframe (sandbox="" — no scripts, forms or
// same-origin access); LaTeX compiles to PDF through the export endpoint and
// shows the PDF in an iframe (server-side XeLaTeX/Typst in an isolated temp dir).

import { useEffect, useState } from "react";
import {
  PAMPHLET_FORMAT_LABELS,
  isPamphletFormat,
  type PamphletFormat,
} from "@/lib/constants";
import { MarkdownViewer } from "./markdown-viewer";

interface PamphletContentProps {
  content?: string | null;
  format?: PamphletFormat | string | null;
  /** P93.6 — server-sanitized standalone HTML document (HTML format). */
  renderedHtml?: string | null;
  /** P93.7/P93.8 — pamphlet id used to fetch the compiled PDF preview. */
  pamphletId?: string | null;
  loading?: boolean;
}

function PdfPreview({ pamphletId, format }: { pamphletId: string; format: "latex" | "typst" }) {
  const [state, setState] = useState<{ url?: string; error?: string; loading: boolean }>({
    loading: true,
  });

  useEffect(() => {
    let alive = true;
    let objectUrl: string | undefined;
    setState({ loading: true });
    (async () => {
      try {
        const res = await fetch(`/api/v1/pamphlets/${pamphletId}/export?target=pdf`, {
          credentials: "same-origin",
        });
        if (!res.ok) {
          let message = "پیش‌نمایش PDF ساخته نشد";
          try {
            const data = (await res.json()) as { error?: string };
            if (data?.error) message = data.error;
          } catch {
            /* non-JSON error body */
          }
          throw new Error(message);
        }
        const blob = await res.blob();
        if (!alive) return;
        objectUrl = URL.createObjectURL(blob);
        setState({ url: objectUrl, loading: false });
      } catch (e) {
        if (alive) {
          setState({
            error: e instanceof Error ? e.message : "پیش‌نمایش PDF ساخته نشد",
            loading: false,
          });
        }
      }
    })();
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [pamphletId]);

  if (state.loading) {
    return (
      <div
        role="status"
        data-format={format}
        className="border-2 border-dashed border-edge bg-muted/40 p-4 text-sm leading-7 text-muted-foreground"
      >
        در حال ساخت پیش‌نمایش PDF از سند {PAMPHLET_FORMAT_LABELS[format]}…
      </div>
    );
  }
  if (state.error || !state.url) {
    return (
      <div
        role="alert"
        data-format={format}
        className="border-2 border-danger/50 bg-danger/5 p-4 text-sm leading-7 text-danger"
      >
        {state.error ?? "پیش‌نمایش PDF ساخته نشد"}
      </div>
    );
  }
  return (
    <iframe
      src={state.url}
      title="پیش‌نمایش PDF جزوه"
      className="h-[72vh] min-h-[480px] w-full border-0 bg-white"
    />
  );
}

export function PamphletContent({
  content,
  format,
  renderedHtml,
  pamphletId,
  loading,
}: PamphletContentProps) {
  if (loading) return <MarkdownViewer loading />;
  if (isPamphletFormat(format) && format === "markdown") {
    return <MarkdownViewer content={content} />;
  }
  if (isPamphletFormat(format) && format === "html") {
    if (renderedHtml) {
      return (
        <iframe
          sandbox=""
          srcDoc={renderedHtml}
          title="محتوای جزوه"
          referrerPolicy="no-referrer"
          className="h-[72vh] min-h-[480px] w-full border-0 bg-white"
        />
      );
    }
    return (
      <div
        role="status"
        data-format="html"
        className="border-2 border-dashed border-edge bg-muted/40 p-4 text-sm leading-7 text-muted-foreground"
      >
        پیش‌نمایش HTML پس از انتشار در صفحهٔ جزوه نمایش داده می‌شود.
      </div>
    );
  }
  if (isPamphletFormat(format) && (format === "latex" || format === "typst")) {
    if (pamphletId) return <PdfPreview pamphletId={pamphletId} format={format} />;
    return (
      <div
        role="status"
        data-format={format}
        className="border-2 border-dashed border-edge bg-muted/40 p-4 text-sm leading-7 text-muted-foreground"
      >
        پیش‌نمایش PDF از سند {PAMPHLET_FORMAT_LABELS[format]} پس از انتشار در صفحهٔ جزوه نمایش داده می‌شود.
      </div>
    );
  }
  const safeFormat: PamphletFormat = isPamphletFormat(format) ? format : "markdown";
  const label = PAMPHLET_FORMAT_LABELS[safeFormat];
  return (
    <div
      role="status"
      data-format={safeFormat}
      className="border-2 border-dashed border-edge bg-muted/40 p-4 text-sm leading-7 text-muted-foreground"
    >
      نمایش و پیش‌نمایش قالب {label} در به‌روزرسانی بعدی فعال می‌شود؛ محتوای این نسخه ذخیره شده است و
      پس از فعال‌شدن موتور این قالب نمایش داده می‌شود.
    </div>
  );
}
