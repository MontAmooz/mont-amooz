"use client";

// مُنت‌آموز — pamphlet content renderer (GFM + footnotes + highlighted code +
// sanitized inline HTML + $math$ via KaTeX, RTL). Shared plugin list and
// allowlist live in src/lib/markdown-config.ts (ADR-0023).

import ReactMarkdown from "react-markdown";
import "katex/dist/katex.min.css";
import { Skeleton } from "@/components/ui/skeleton";
import {
  MARKDOWN_REHYPE_PLUGINS,
  MARKDOWN_REMARK_PLUGINS,
} from "@/lib/markdown-config";
import { MarkdownPre } from "./markdown-code";

interface MarkdownViewerProps {
  content?: string | null;
  loading?: boolean;
}

const MARKDOWN_COMPONENTS = {
  pre: MarkdownPre,
  a: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => {
    const external = typeof href === "string" && /^https?:\/\//i.test(href);
    return (
      <a
        {...props}
        href={href}
        {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      >
        {children}
      </a>
    );
  },
};

const REHYPE_PLUGINS = MARKDOWN_REHYPE_PLUGINS;
const REMARK_PLUGINS = MARKDOWN_REMARK_PLUGINS;

export function MarkdownViewer({ content, loading }: MarkdownViewerProps) {
  if (loading) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="در حال بارگذاری محتوا">
        <Skeleton className="h-7 w-2/3" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (!content) {
    return <p className="text-sm text-muted-foreground">محتوایی برای نمایش ثبت نشده است.</p>;
  }

  return (
    <div dir="rtl" className="oeg-markdown">
      <ReactMarkdown
        remarkPlugins={REMARK_PLUGINS}
        rehypePlugins={REHYPE_PLUGINS}
        components={MARKDOWN_COMPONENTS}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
