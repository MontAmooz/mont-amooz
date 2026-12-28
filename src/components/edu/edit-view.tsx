"use client";

// مُنت‌آموز — edit content view (author only): publishes a new version.
// ADR-0023: a new version may change the format; the previous version keeps
// its own format in history.

import { ArrowRight, FileScan, History } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { api } from "@/lib/client";
import {
  PAMPHLET_CONTENT_MIN_LENGTH,
  PAMPHLET_FORMAT_LABELS,
  PAMPHLET_FORMATS,
  type PamphletFormat,
} from "@/lib/constants";
import { toFaDigits } from "@/lib/format";
import type { PamphletDetail } from "@/lib/types";
import { ErrorBox, PageSkeleton, Spinner } from "./bits";
import { ContentEditor } from "./content-editor";
import { useFetch } from "./hooks";
import { navigate } from "./router";

export function EditView({ id }: { id: string }) {
  const { toast } = useToast();
  const detail = useFetch<PamphletDetail>(
    () => api<PamphletDetail>(`/pamphlets/${id}`),
    [id]
  );

  const [content, setContent] = useState("");
  const [format, setFormat] = useState<PamphletFormat>("markdown");
  const [summary, setSummary] = useState("");
  const [saving, setSaving] = useState(false);
  const initialized = useRef(false);
  const redirected = useRef(false);

  // load current content/format once per pamphlet
  useEffect(() => {
    if (detail.data && !initialized.current) {
      initialized.current = true;
      setContent(detail.data.content);
      setFormat(detail.data.format ?? "markdown");
    }
  }, [detail.data]);

  // author-only guard
  useEffect(() => {
    if (detail.data && !detail.data.isMine && !redirected.current) {
      redirected.current = true;
      toast({
        title: "دسترسی محدود",
        description:
          "فقط نویسندهٔ جزوه می‌تواند نسخهٔ جدید ثبت کند؛ می‌توانید از جزوه فورک بگیرید و نسخهٔ خودتان را بسازید.",
        variant: "destructive",
      });
      navigate(`#/pamphlet/${id}`);
    }
  }, [detail.data, id, toast]);

  if (detail.loading && !detail.data) {
    return <PageSkeleton />;
  }

  if (detail.error || !detail.data) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <ErrorBox message={detail.error ?? "جزوه پیدا نشد."} onRetry={detail.retry} status={detail.errorStatus} offline={detail.errorOffline} />
      </div>
    );
  }

  if (!detail.data.isMine) {
    return <PageSkeleton />; // redirecting to detail with error toast
  }

  async function save() {
    if (content.trim().length < PAMPHLET_CONTENT_MIN_LENGTH) {
      toast({
        title: "محتوا خیلی کوتاه است",
        description: `محتوای نسخه باید حداقل ${toFaDigits(PAMPHLET_CONTENT_MIN_LENGTH)} نویسه باشد`,
        variant: "destructive",
      });
      return;
    }
    setSaving(true);
    try {
      const { versionNumber } = await api<{ versionNumber: number }>(
        `/pamphlets/${id}/versions`,
        {
          method: "POST",
          json: { content, format, changeSummary: summary.trim() || undefined },
        }
      );
      toast({
        title: `نسخهٔ ${toFaDigits(versionNumber)} ثبت شد`,
        description: "تغییرات شما در تاریخچهٔ جزوه قابل مشاهده است.",
      });
      navigate(`#/pamphlet/${id}`);
    } catch (err) {
      toast({
        title: "ثبت نسخه ناموفق بود",
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  }

  const p = detail.data;

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <a
        href={`#/pamphlet/${id}`}
        className="inline-flex h-9 items-center gap-1 text-sm font-bold text-muted-foreground transition-colors hover:text-primary"
      >
        <ArrowRight className="size-4" aria-hidden="true" /> بازگشت به جزوه
      </a>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-black md:text-3xl">ویرایش: {p.title}</h1>
        <Badge variant="outline" className="border-2 border-edge px-2 font-bold">
          نسخهٔ فعلی: v{toFaDigits(p.latestVersionNumber)}
        </Badge>
        <Badge variant="outline" className="border-2 border-edge px-2 font-bold">
          قالب: {PAMPHLET_FORMAT_LABELS[p.format ?? "markdown"]}
        </Badge>
      </div>
      <p className="mt-2 text-sm leading-7 text-muted-foreground">
        محتوای جدید به‌عنوان نسخهٔ بعدی ثبت می‌شود؛ تاریخچهٔ نسخه‌های قبلی و قالب هر نسخه محفوظ می‌ماند.
      </p>
      <a
        href="#/ocr"
        className="mt-3 inline-flex h-9 items-center gap-1 border-2 border-edge bg-card px-3 text-sm font-bold transition-colors hover:bg-muted"
      >
        <FileScan className="size-4" aria-hidden="true" /> پیش‌نویس‌های OCR من
      </a>

      <div className="mt-8 space-y-6 border-2 border-edge bg-card p-4 md:p-8">
        <div className="space-y-1.5">
          <Label className="text-sm font-black">قالب محتوای این نسخه</Label>
          <Select value={format} onValueChange={(v) => setFormat(v as PamphletFormat)}>
            <SelectTrigger
              className="h-11 w-full border-2 bg-card font-medium md:h-10"
              aria-label="قالب محتوای این نسخه"
            >
              <SelectValue placeholder="انتخاب کنید" />
            </SelectTrigger>
            <SelectContent>
              {PAMPHLET_FORMATS.map((f) => (
                <SelectItem key={f} value={f}>
                  {PAMPHLET_FORMAT_LABELS[f]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            تغییر قالب فقط بر همین نسخهٔ جدید اثر می‌گذارد؛ نسخه‌های قبلی قالب خودشان را نگه می‌دارند.
          </p>
        </div>

        <ContentEditor value={content} onChange={setContent} format={format} />

        <div className="space-y-1.5">
          <Label htmlFor="change-summary" className="text-sm font-black">
            خلاصهٔ تغییرات این نسخه
          </Label>
          <Input
            id="change-summary"
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="مثلاً: افزودن تمرین‌های فصل ۲ و اصلاح دو اشتباه تایپی"
            className="h-11 border-2 bg-card md:h-10"
          />
          <p className="text-xs text-muted-foreground">
            این خلاصه در تاریخچهٔ نسخه‌ها نمایش داده می‌شود — مثل پیام کامیت در گیت.
          </p>
        </div>
      </div>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <Button
          variant="outline"
          onClick={() => navigate(`#/pamphlet/${id}`)}
          className="h-11 border-2 border-edge font-bold hover:bg-muted md:h-10"
        >
          انصراف
        </Button>
        <Button
          onClick={() => void save()}
          disabled={saving}
          className="oeg-hard-shadow h-12 border-2 border-edge px-8 text-base font-black transition-all duration-150 active:translate-x-1 active:translate-y-1 active:shadow-none"
        >
          {saving ? <Spinner /> : <History className="size-5" aria-hidden="true" />}
          ثبت نسخهٔ جدید
        </Button>
      </div>
    </div>
  );
}
