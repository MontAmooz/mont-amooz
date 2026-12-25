// مُنت‌آموز — Markdown (GFM + KaTeX + sanitized inline HTML) → safe HTML.
// Shared pipeline for server-side export/preview (ADR-0023); the client
// renderer uses the same plugin list and sanitize schema from markdown-config.

import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import rehypeStringify from "rehype-stringify";
import {
  MARKDOWN_REHYPE_PLUGINS,
  MARKDOWN_REMARK_PLUGINS,
} from "./markdown-config";

export function renderMarkdownToSafeHtml(content: string): string {
  if (!content) return "";
  return String(
    unified()
      .use(remarkParse)
      .use(MARKDOWN_REMARK_PLUGINS)
      .use(remarkRehype, { allowDangerousHtml: true })
      .use(MARKDOWN_REHYPE_PLUGINS)
      .use(rehypeStringify)
      .processSync(content)
  );
}
