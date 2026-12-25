// مُنت‌آموز — standalone Markdown documents (P93.3 attachment preview,
// P93.5 export). Both render through the shared safe Markdown pipeline
// (renderMarkdownToSafeHtml) and add a trusted, self-contained style block:
// iframe previews and exported files do not load the app's globals.css.

import { renderMarkdownToSafeHtml } from "./markdown";

export const MARKDOWN_PREVIEW_MAX_CHARS = 500_000;

export const MARKDOWN_DOCUMENT_STYLE = `
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{padding:1.25rem;background:#fff;color:#111827;font-family:Vazirmatn,Tahoma,system-ui,sans-serif;line-height:2;word-break:break-word}
.oeg-export-header{margin:0 0 1.75rem;padding-bottom:1rem;border-bottom:3px solid #111827}
.oeg-export-header h1{font-size:1.8rem;font-weight:800;margin:0 0 .5rem;border:none;padding:0}
.oeg-export-header p{margin:0;color:#4b5563;font-size:.9rem}
.oeg-markdown h1{font-size:1.6rem;font-weight:800;margin:1.4rem 0 .8rem;border-bottom:3px solid #111827;padding-bottom:.5rem}
.oeg-markdown h2{font-size:1.3rem;font-weight:800;margin:1.3rem 0 .7rem;border-inline-start:5px solid #dd614c;padding-inline-start:.7rem}
.oeg-markdown h3{font-size:1.1rem;font-weight:700;margin:1.1rem 0 .5rem;color:#b4442f}
.oeg-markdown p{margin:.65rem 0}
.oeg-markdown ul,.oeg-markdown ol{margin:.7rem 0;padding-inline-start:1.4rem}
.oeg-markdown ul{list-style:disc}
.oeg-markdown ol{list-style:decimal}
.oeg-markdown li{margin:.3rem 0}
.oeg-markdown strong{font-weight:800}
.oeg-markdown blockquote{border-inline-start:4px solid #daa144;background:#fdf6e7;padding:.7rem 1rem;margin:1rem 0}
.oeg-markdown code{font-family:"JetBrains Mono",ui-monospace,monospace;background:#f3f4f6;border:1px solid #e5e7eb;padding:.1rem .35rem;font-size:.85em;direction:ltr;display:inline-block}
.oeg-markdown pre{background:#111827;color:#f9fafb;padding:1rem;margin:1rem 0;overflow-x:auto;direction:ltr;text-align:left;white-space:pre-wrap;word-break:break-word}
.oeg-markdown pre code{background:transparent;border:none;color:inherit;padding:0;display:block;white-space:pre-wrap}
.oeg-markdown table{width:100%;border-collapse:collapse;margin:1rem 0;font-size:.92em}
.oeg-markdown th{background:#111827;color:#fff;font-weight:700}
.oeg-markdown th,.oeg-markdown td{border:1px solid #e5e7eb;padding:.5rem .75rem;text-align:right}
.oeg-markdown hr{border:none;border-top:2px dashed #e5e7eb;margin:1.4rem 0}
.oeg-markdown a{color:#b4442f;text-decoration:underline;text-underline-offset:3px;font-weight:600}
.oeg-markdown img{max-width:100%;height:auto}
.oeg-markdown del{opacity:.7}
.oeg-markdown .contains-task-list{list-style:none;padding-inline-start:.25rem}
.oeg-markdown .task-list-item input[type="checkbox"]{margin-inline-end:.4rem;vertical-align:middle;accent-color:#dd614c}
.oeg-markdown .footnotes{margin-top:2rem;border-top:2px solid #e5e7eb;font-size:.9em}
.oeg-markdown .footnotes-sep{display:none}
.oeg-markdown .footnotes ol{padding-inline-start:1.4rem}
.oeg-markdown a[data-footnote-backref]{text-decoration:none;margin-inline-start:.35rem}
.katex{font-size:1.05em;direction:ltr;unicode-bidi:isolate}
@media print{body{padding:0}.oeg-markdown pre{white-space:pre-wrap}}
`.trim();

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

interface MarkdownDocumentOptions {
  title?: string;
  headerHtml?: string;
  maxChars?: number;
}

/**
 * Full standalone HTML document for Markdown content. Input is capped before
 * parsing so the output never cuts a tag in half; the style block is a
 * trusted constant, never user content.
 */
export function renderMarkdownDocumentHtml(
  content: string,
  options: MarkdownDocumentOptions = {}
): string {
  const maxChars = options.maxChars ?? Number.POSITIVE_INFINITY;
  const body = renderMarkdownToSafeHtml(
    Number.isFinite(maxChars) ? content.slice(0, maxChars) : content
  );
  return [
    "<!doctype html>",
    '<html dir="rtl" lang="fa">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    options.title ? `<title>${escapeHtml(options.title)}</title>` : "",
    `<style>${MARKDOWN_DOCUMENT_STYLE}</style>`,
    "</head>",
    "<body>",
    options.headerHtml ?? "",
    `<div class="oeg-markdown">${body}</div>`,
    "</body>",
    "</html>",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Full standalone HTML document for a Markdown attachment preview (P93.3).
 */
export function renderMarkdownAttachmentHtml(content: string): string {
  return renderMarkdownDocumentHtml(content, {
    maxChars: MARKDOWN_PREVIEW_MAX_CHARS,
  });
}
