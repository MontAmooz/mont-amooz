"use client";

// مُنت‌آموز — shared content editor with live preview (create + edit views).
// Format-aware since ADR-0023/P93.4: Markdown keeps the rich preview; other
// formats edit raw source (LTR) and show an explicit preview notice for now.

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PAMPHLET_FORMAT_LABELS, type PamphletFormat } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { PamphletContent } from "./pamphlet-content";

interface ContentEditorProps {
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  format?: PamphletFormat;
}

const PLACEHOLDERS: Record<PamphletFormat, string> = {
  markdown:
    "# عنوان درس\n\nمتن جزوه را اینجا بنویسید…\n\nفرمول درجا: $x^2 + y^2$\nفرمول نمایشی: $$\\frac{a}{b}$$",
  latex:
    "\\documentclass{article}\n\\usepackage{xepersian}\n\\begin{document}\n\\section{عنوان درس}\nمتن جزوه را اینجا بنویسید…\n\\end{document}",
  typst:
    "#set text(lang: \"fa\", dir: rtl)\n= عنوان درس\nمتن جزوه را اینجا بنویسید…",
  html:
    "<article dir=\"rtl\" lang=\"fa\">\n  <h1>عنوان درس</h1>\n  <p>متن جزوه را اینجا بنویسید…</p>\n</article>",
};

export function ContentEditor({ value, onChange, invalid, format = "markdown" }: ContentEditorProps) {
  const [preview, setPreview] = useState(false);
  const isMarkdown = format === "markdown";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label className="text-sm font-black">
          محتوای جزوه <span className="text-danger">*</span>
          <span className="ms-2 text-xs font-bold text-muted-foreground">
            ({PAMPHLET_FORMAT_LABELS[format]})
          </span>
        </Label>
        <div className="flex items-center gap-1" role="tablist" aria-label="حالت ویرایش محتوا">
          <Button
            type="button"
            size="sm"
            variant={preview ? "outline" : "secondary"}
            onClick={() => setPreview(false)}
            className={cn("h-9 border-2 font-bold", !preview && "border-edge")}
            aria-pressed={!preview}
          >
            ویرایش
          </Button>
          <Button
            type="button"
            size="sm"
            variant={preview ? "secondary" : "outline"}
            onClick={() => setPreview(true)}
            className={cn("h-9 border-2 font-bold", preview && "border-edge")}
            aria-pressed={preview}
          >
            پیش‌نمایش
          </Button>
        </div>
      </div>

      {preview ? (
        <div className="oeg-scroll max-h-[32rem] min-h-80 overflow-y-auto border-2 border-edge bg-card p-4 md:p-6">
          <PamphletContent content={value} format={format} />
        </div>
      ) : (
        <Textarea
          dir={isMarkdown ? "rtl" : "ltr"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={PLACEHOLDERS[format]}
          className={cn(
            "min-h-80 border-2 bg-card p-4 text-sm leading-8",
            !isMarkdown && "oeg-mono",
            invalid && "border-danger"
          )}
        />
      )}

      {isMarkdown ? (
        <p className="text-xs leading-6 text-muted-foreground">
          از قالب‌بندی مارک‌داون استفاده کنید: <span className="oeg-mono" dir="ltr">#</span> عنوان،{" "}
          <span className="oeg-mono" dir="ltr">**مهم**</span>، فهرست‌ها،{" "}
          <span className="oeg-mono" dir="ltr">- [ ]</span> چک‌لیست،{" "}
          <span className="oeg-mono" dir="ltr">~~حذف~~</span>، جدول‌ها،{" "}
          <span className="oeg-mono" dir="ltr">```js</span> بلوک کد رنگی،{" "}
          <span className="oeg-mono" dir="ltr">[^۱]</span> پانویس و HTML امن (بدون اسکریپت یا استایل). فرمول‌های ریاضی با{" "}
          <span className="oeg-mono" dir="ltr">$فرمول$</span> (درجا) و{" "}
          <span className="oeg-mono" dir="ltr">$$نمایشی$$</span> پشتیبانی می‌شوند.
        </p>
      ) : (
        <p className="text-xs leading-6 text-muted-foreground">
          محتوای {PAMPHLET_FORMAT_LABELS[format]} را به‌صورت متن خام وارد کنید.{" "}
          {format === "html"
            ? "پیش‌نمایش HTML پس از انتشار در صفحهٔ جزوه نمایش داده می‌شود و خروجی HTML و PDF از همان‌جا قابل دانلود است. اسکریپت، فرم، استایل و رویدادها حذف می‌شوند."
                         : format === "latex"
               ? "سند LaTeX باید کامل باشد (\\documentclass و \\begin{document} … \\end{document}). پس از انتشار، پیش‌نمایش PDF و دانلود PDF در صفحهٔ جزوه فعال است؛ \\input، \\write18 و بسته‌های دسترسی به فایل مجاز نیستند."
               : format === "typst"
                 ? "سند Typst باید دارای حداقل یک بلوک یا عبارت باشد. پس از انتشار، پیش‌نمایش PDF و دانلود PDF در صفحهٔ جزوه فعال است؛ ماکروهای فایل/پوسته (read/image/include/import/sys/json/toml/xml/yaml/cbor) و import «@preview» مجاز نیستند."
                 : "پیش‌نمایش و ساخت خروجی این قالب پس از فعال‌شدن موتور آن در دسترس قرار می‌گیرد."}
        </p>
      )}
    </div>
  );
}
