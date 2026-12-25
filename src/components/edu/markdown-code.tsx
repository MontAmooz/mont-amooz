"use client";

// مُنت‌آموز — highlighted fenced code blocks for the Markdown renderer.
// Only allowlisted languages are registered (PrismLight) and very large
// blocks fall back to plain <pre> to keep the reader responsive.

import { isValidElement, type ReactNode } from "react";
import { PrismLight as SyntaxHighlighter } from "react-syntax-highlighter";
import oneDark from "react-syntax-highlighter/dist/esm/styles/prism/one-dark";
import bash from "react-syntax-highlighter/dist/esm/languages/prism/bash";
import c from "react-syntax-highlighter/dist/esm/languages/prism/c";
import cpp from "react-syntax-highlighter/dist/esm/languages/prism/cpp";
import csharp from "react-syntax-highlighter/dist/esm/languages/prism/csharp";
import css from "react-syntax-highlighter/dist/esm/languages/prism/css";
import go from "react-syntax-highlighter/dist/esm/languages/prism/go";
import java from "react-syntax-highlighter/dist/esm/languages/prism/java";
import javascript from "react-syntax-highlighter/dist/esm/languages/prism/javascript";
import json from "react-syntax-highlighter/dist/esm/languages/prism/json";
import jsx from "react-syntax-highlighter/dist/esm/languages/prism/jsx";
import latex from "react-syntax-highlighter/dist/esm/languages/prism/latex";
import markdown from "react-syntax-highlighter/dist/esm/languages/prism/markdown";
import markup from "react-syntax-highlighter/dist/esm/languages/prism/markup";
import matlab from "react-syntax-highlighter/dist/esm/languages/prism/matlab";
import python from "react-syntax-highlighter/dist/esm/languages/prism/python";
import rust from "react-syntax-highlighter/dist/esm/languages/prism/rust";
import sql from "react-syntax-highlighter/dist/esm/languages/prism/sql";
import tsx from "react-syntax-highlighter/dist/esm/languages/prism/tsx";
import typescript from "react-syntax-highlighter/dist/esm/languages/prism/typescript";
import yaml from "react-syntax-highlighter/dist/esm/languages/prism/yaml";
import { highlightLanguageFor, MAX_HIGHLIGHT_CHARS } from "@/lib/markdown-config";

const LANGUAGE_MODULES: Record<string, unknown> = {
  bash,
  c,
  cpp,
  csharp,
  css,
  go,
  java,
  javascript,
  json,
  jsx,
  latex,
  markdown,
  markup,
  matlab,
  python,
  rust,
  sql,
  tsx,
  typescript,
  yaml,
};

for (const [name, language] of Object.entries(LANGUAGE_MODULES)) {
  SyntaxHighlighter.registerLanguage(name, language);
}

function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement(node)) {
    return textOf((node.props as { children?: ReactNode }).children);
  }
  return "";
}

/** `pre` renderer: upgrades fenced blocks with a known language to Prism. */
export function MarkdownPre({ children }: { children?: ReactNode }) {
  if (isValidElement(children)) {
    const props = children.props as { className?: string; children?: ReactNode };
    const language = highlightLanguageFor(props.className);
    const raw = textOf(props.children);
    if (language && raw.length <= MAX_HIGHLIGHT_CHARS) {
      return (
        <div className="oeg-code-shell" dir="ltr" data-language={language}>
          <SyntaxHighlighter
            language={language}
            style={oneDark}
            customStyle={{
              margin: 0,
              padding: "1rem",
              background: "#111827",
              fontSize: "0.85rem",
              direction: "ltr",
              textAlign: "left",
            }}
            codeTagProps={{ className: props.className }}
          >
            {raw.replace(/\n$/, "")}
          </SyntaxHighlighter>
        </div>
      );
    }
  }
  return <pre>{children}</pre>;
}
