// مُنت‌آموز — shared Markdown/GFM configuration used by the client renderer
// and the server export pipeline (ADR-0023). Inline HTML is untrusted: the
// allowlist below is the single source of truth for both paths.

import type { PluggableList } from "unified";
import { defaultSchema, type Options as SanitizeSchema } from "rehype-sanitize";

import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import rehypeKatex from "rehype-katex";

/** Maximum characters we hand to the syntax highlighter in the browser. */
export const MAX_HIGHLIGHT_CHARS = 20_000;

/**
 * Shared allowlist for Markdown/GFM and the HTML format (ADR-0023 §4):
 * - links/sources only http(s)/mailto, never javascript:/data:
 * - no scripts, frames, forms, style elements or attributes, event handlers
 * - images may carry alt/title; no inline styles.
 * Elements in `strip` are removed together with their children so CSS/JS text
 * never leaks into the rendered document as plain text.
 */
const sharedSanitizeBase = {
  ...defaultSchema,
  strip: [
    ...(defaultSchema.strip ?? []),
    "style",
    "iframe",
    "object",
    "embed",
    "form",
    "template",
    "noscript",
  ],
  attributes: {
    ...defaultSchema.attributes,
    a: [...(defaultSchema.attributes?.a ?? []), "title"],
    img: [...(defaultSchema.attributes?.img ?? []), "alt", "title", "width", "height"],
  },
  protocols: {
    ...defaultSchema.protocols,
    href: ["http", "https", "mailto"],
    src: ["http", "https"],
  },
};

/** GitHub-flavoured allowlist (tables, task-list checkboxes, footnotes, code). */
export const markdownSanitizeSchema: SanitizeSchema = sharedSanitizeBase;

/** HTML pamphlet allowlist: the Markdown allowlist plus document sections. */
export const htmlSanitizeSchema: SanitizeSchema = {
  ...sharedSanitizeBase,
  tagNames: [
    ...(sharedSanitizeBase.tagNames ?? []),
    "article",
    "main",
    "header",
    "footer",
    "figure",
    "figcaption",
    "mark",
  ],
};

export const MARKDOWN_REMARK_PLUGINS: PluggableList = [remarkGfm, remarkMath];

/**
 * Rehype order matters: raw HTML is parsed first, then sanitized, and only
 * then KaTeX turns math nodes into markup (KaTeX runs with trust: false).
 */
export const MARKDOWN_REHYPE_PLUGINS: PluggableList = [
  rehypeRaw,
  [rehypeSanitize, markdownSanitizeSchema],
  rehypeKatex,
];

const LANGUAGE_ALIASES: Record<string, string> = {
  js: "javascript",
  jsx: "jsx",
  ts: "typescript",
  tsx: "tsx",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  py: "python",
  html: "markup",
  xml: "markup",
  svg: "markup",
  yml: "yaml",
  md: "markdown",
  tex: "latex",
  "c++": "cpp",
  cs: "csharp",
  rs: "rust",
  golang: "go",
};

/** Languages registered in the client highlighter (see markdown-code.tsx). */
export const HIGHLIGHT_LANGUAGES = [
  "bash",
  "c",
  "cpp",
  "csharp",
  "css",
  "go",
  "java",
  "javascript",
  "json",
  "jsx",
  "latex",
  "markdown",
  "markup",
  "matlab",
  "python",
  "rust",
  "sql",
  "tsx",
  "typescript",
  "yaml",
] as const;

const REGISTERED_LANGUAGES = new Set<string>(HIGHLIGHT_LANGUAGES);

/** Normalizes a `language-xxx` class into a supported highlighter language. */
export function highlightLanguageFor(className: unknown): string | null {
  if (typeof className !== "string") return null;
  const match = /(?:^|\s)language-([\w+#-]+)/.exec(className);
  if (!match) return null;
  const raw = match[1].toLowerCase();
  const language = LANGUAGE_ALIASES[raw] ?? raw;
  return REGISTERED_LANGUAGES.has(language) ? language : null;
}
