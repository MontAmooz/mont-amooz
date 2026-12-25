// مُنت‌آموز — HTML pamphlet format (ADR-0023 §4, P93.6).
// Raw HTML content is untrusted: sanitize with the shared allowlist on write,
// on render and on export (defense in depth). Display always happens inside a
// sandboxed iframe (sandbox="" — no scripts, forms or same-origin access).

import { unified } from "unified";
import rehypeParse from "rehype-parse";
import rehypeSanitize from "rehype-sanitize";
import rehypeStringify from "rehype-stringify";
import { htmlSanitizeSchema } from "@/lib/markdown-config";
import { escapeHtml, MARKDOWN_DOCUMENT_STYLE } from "@/lib/markdown-preview";

/** Sanitized HTML fragment (never a document shell). */
export function sanitizeHtmlFragment(content: string): string {
  return String(
    unified()
      .use(rehypeParse, { fragment: true })
      .use(rehypeSanitize, htmlSanitizeSchema)
      .use(rehypeStringify)
      .processSync(content)
  );
}

interface HtmlDocumentOptions {
  title?: string;
  headerHtml?: string;
}

/**
 * Standalone safe HTML document for display in the sandboxed iframe and for
 * HTML/PDF export. The style block is a trusted constant; the content is
 * sanitized before it is embedded.
 */
export function renderHtmlDocumentHtml(
  content: string,
  options: HtmlDocumentOptions = {}
): string {
  const safeBody = sanitizeHtmlFragment(content);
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
    `<div class="oeg-markdown oeg-html">${safeBody}</div>`,
    "</body>",
    "</html>",
  ]
    .filter(Boolean)
    .join("\n");
}
