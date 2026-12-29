"use client";

// مُنت‌آموز — create pamphlet view (auth required): 3-step wizard.

import { ArrowRight, Check, FileScan, Paperclip, Upload, X } from "lucide-react";
import { Fragment, useRef, useState } from "react";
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
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { api } from "@/lib/client";
import {
  ALL_GRADES,
  DIFFICULTIES,
  FEEDBACK_UNKNOWN_VALUE,
  PAMPHLET_CONTENT_MIN_LENGTH,
  PAMPHLET_FORMAT_LABELS,
  PAMPHLET_FORMATS,
  PAMPHLET_UNKNOWN_LABEL,
  STAGES,
  type PamphletFormat,
  SUBJECTS,
  TEACHING_METHODS,
  gradesForStage,
  isValidStageGrade,
} from "@/lib/constants";
import { faFileSize, faNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AuthRequiredBox, PageSkeleton, Spinner } from "./bits";
import { ContentEditor } from "./content-editor";
import { PamphletContent } from "./pamphlet-content";
import { navigate } from "./router";
import { useEduStore } from "./store";

const STEPS = ["مشخصات جزوه", "محتوای جزوه", "بازبینی و انتشار"] as const;

interface CreateForm {
  title: string;
  description: string;
  stage: string;
  grade: string;
  subject: string;
  chapter: string;
  teachingMethod: string;
  difficulty: string;
  format: PamphletFormat;
  content: string;
}

function Field({
  label,
  required,
  error,
  children,
  hint,
}: {
  label: string;
  required?: boolean;
  error?: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-sm font-black">
        {label}
        {required && <span className="text-danger"> *</span>}
      </Label>
      {children}
      {hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error && (
        <p className="text-xs font-bold text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function CreateView() {
  const { user, sessionLoaded } = useEduStore();
  const { toast } = useToast();

  const [step, setStep] = useState(0);
  const [form, setForm] = useState<CreateForm>({
    title: "",
    description: "",
    stage: "",
    grade: "",
    subject: "",
    chapter: "",
    teachingMethod: "",
    difficulty: "",
    format: "markdown",
    content: "",
  });
  const [errors, setErrors] = useState<Partial<Record<keyof CreateForm, string>>>({});
  const [publishing, setPublishing] = useState(false);
  // ADR-0012 — optional attachment held client-side until after the pamphlet POST
  const [attachment, setAttachment] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // P31.7 — optional page photo: uploaded after the pamphlet exists, then an
  // OCR job is created from the OcrUpload row and the review route opens.
  const [ocrImage, setOcrImage] = useState<File | null>(null);
  const ocrInputRef = useRef<HTMLInputElement>(null);

  function pickAttachment(f: File | null) {
    setAttachment(f);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function pickOcrImage(f: File | null) {
    setOcrImage(f);
    if (ocrInputRef.current) ocrInputRef.current.value = "";
  }

  if (!sessionLoaded) {
    return <PageSkeleton />;
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16">
        <AuthRequiredBox
          title="برای بارگذاری جزوه وارد حساب کاربری شوید"
          hint="جزوه‌ها با نام نویسنده منتشر می‌شوند؛ برای ثبت مالکیت فکری باید عضو کتابخانه باشید."
        />
      </div>
    );
  }

  function set<K extends keyof CreateForm>(key: K, value: CreateForm[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  }

  function validateStep0(): boolean {
    const e: Partial<Record<keyof CreateForm, string>> = {};
    if (form.title.trim().length < 3) e.title = "عنوان جزوه را وارد کنید (حداقل ۳ حرف).";
    if (!form.grade) e.grade = "پایهٔ تحصیلی را انتخاب کنید.";
    if (!form.subject) e.subject = "درس را انتخاب کنید.";
    if (!form.teachingMethod) e.teachingMethod = "روش تدریس را انتخاب کنید.";
    if (!form.difficulty) e.difficulty = "سطح جزوه را انتخاب کنید.";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function next() {
    if (step === 0 && !validateStep0()) return;
    if (step === 1 && form.content.trim().length < PAMPHLET_CONTENT_MIN_LENGTH) {
      setErrors({ content: `محتوای جزوه باید حداقل ${faNumber(PAMPHLET_CONTENT_MIN_LENGTH)} نویسه باشد` });
      return;
    }
    setErrors({});
    setStep((s) => Math.min(2, s + 1));
  }

  async function publish() {
    setPublishing(true);
    try {
      const { id } = await api<{ id: string }>("/pamphlets", {
        method: "POST",
        json: {
          title: form.title.trim(),
          description: form.description.trim() || undefined,
          grade: form.grade,
          stage: form.stage || undefined,
          // ADR-0026 — «نمی‌دانم» = خالی: بازخورد جامعه پرش می‌کند
          subject: form.subject === FEEDBACK_UNKNOWN_VALUE ? undefined : form.subject,
          chapter: form.chapter.trim() || undefined,
          teachingMethod:
            form.teachingMethod === FEEDBACK_UNKNOWN_VALUE ? undefined : form.teachingMethod,
          difficulty: form.difficulty === FEEDBACK_UNKNOWN_VALUE ? undefined : form.difficulty,
          format: form.format,
          content: form.content,
        },
      });
      // ADR-0012 — attachment upload happens after the pamphlet exists; a
      // failed upload never blocks the publication (attachment is optional).
      if (attachment) {
        try {
          const fd = new FormData();
          fd.append("file", attachment);
          await api(`/pamphlets/${id}/attachments`, { method: "POST", form: fd });
        } catch (err) {
          toast({
            title: "جزوه منتشر شد، اما آپلود پیوست ناموفق بود",
            description: err instanceof Error ? err.message : undefined,
            variant: "destructive",
          });
        }
      }
      // P31.7 — direct image upload: the pamphlet exists now, so the upload can
      // be authorized against it. A failed OCR start never blocks publication.
      let ocrJobId: string | null = null;
      if (ocrImage) {
        try {
          const fd = new FormData();
          fd.append("file", ocrImage);
          fd.append("pamphletId", id);
          const up = await api<{ uploadId: string }>("/ocr/uploads", {
            method: "POST",
            form: fd,
          });
          const job = await api<{ id: string }>("/ocr/jobs", {
            method: "POST",
            json: { sourceType: "UPLOAD", uploadId: up.uploadId, pamphletId: id },
          });
          ocrJobId = job.id;
        } catch (err) {
          toast({
            title: "جزوه منتشر شد، اما شروع تبدیل OCR ناموفق بود",
            description: err instanceof Error ? err.message : undefined,
            variant: "destructive",
          });
        }
      }
      toast({
        title: "جزوه شما منتشر شد!",
        description: "نامتان برای همیشه کنارش می‌ماند؛ منتظر بازخورد جامعه باشید.",
      });
      navigate(ocrJobId ? `#/ocr/${ocrJobId}` : `#/pamphlet/${id}`);
    } catch (err) {
      toast({
        title: "انتشار جزوه ناموفق بود",
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      });
    } finally {
      setPublishing(false);
    }
  }

  const selectTrigger = (invalid?: boolean) =>
    cn("h-11 w-full border-2 bg-card font-medium md:h-10", invalid && "border-danger");

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-3xl font-black">بارگذاری جزوهٔ جدید</h1>
      <p className="mt-2 text-sm leading-7 text-muted-foreground">
        جزوهٔ شما با نام خودتان منتشر می‌شود و دیگران می‌توانند برای آن پیشنهاد اصلاح بدهند؛ در ۳ مرحله ساده آماده‌اش کنید.
      </p>

      {/* stepper */}
      <ol className="mt-10 flex items-start" aria-label="مراحل بارگذاری">
        {STEPS.map((label, i) => (
          <Fragment key={label}>
            {i > 0 && (
              <div
                aria-hidden="true"
                className={cn(
                  "mt-5 h-0.5 flex-1 border-t-2",
                  i <= step ? "border-primary" : "border-border"
                )}
              />
            )}
            <li className="flex w-28 flex-col items-center gap-1.5 text-center">
              <span
                aria-current={i === step ? "step" : undefined}
                className={cn(
                  "flex size-10 items-center justify-center border-2 text-sm font-black transition-colors",
                  i < step
                    ? "border-primary bg-primary text-white max-lg:text-[#0B0B0B]"
                    : i === step
                      ? "border-edge bg-card text-foreground"
                      : "border-border bg-card text-muted-foreground"
                )}
              >
                {i < step ? <Check className="size-5" aria-hidden="true" /> : faNumber(i + 1)}
              </span>
              <span
                className={cn(
                  "text-xs font-bold leading-5",
                  i === step ? "text-foreground" : "text-muted-foreground"
                )}
              >
                {label}
              </span>
            </li>
          </Fragment>
        ))}
      </ol>

      {/* step body */}
      <div className="mt-8 border-2 border-edge bg-card p-4 md:p-8">
        {step === 0 && (
          <div className="space-y-5">
            <Field label="عنوان جزوه" required error={errors.title}>
              <Input
                value={form.title}
                onChange={(e) => set("title", e.target.value)}
                placeholder="مثلاً: جزوهٔ کامل ریاضی نهم — فصل معادله‌ها"
                className="h-11 border-2 bg-card md:h-10"
              />
            </Field>

            <Field
              label="توضیح کوتاه"
              hint="در یک یا دو خط بگویید این جزوه برای چه کلاس و چه هدفی مناسب است."
            >
              <Textarea
                value={form.description}
                onChange={(e) => set("description", e.target.value)}
                placeholder="مثلاً: جمع‌بندی مفاهیم کلیدی با مثال‌های حل‌شده و تمرین‌های کنکوری…"
                className="min-h-20 border-2 bg-card leading-7"
              />
            </Field>

            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="مقطع تحصیلی" error={errors.stage}>
                <Select
                  value={form.stage}
                  onValueChange={(v) => {
                    set("stage", v);
                    if (form.grade && !isValidStageGrade(v, form.grade)) set("grade", "");
                  }}
                >
                  <SelectTrigger className={selectTrigger(!!errors.stage)} aria-label="مقطع تحصیلی">
                    <SelectValue placeholder="انتخاب کنید" />
                  </SelectTrigger>
                  <SelectContent>
                    {STAGES.map((st) => (
                      <SelectItem key={st} value={st}>{st}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              <Field label="پایهٔ تحصیلی" required error={errors.grade}>
                <Select value={form.grade} onValueChange={(v) => set("grade", v)}>
                  <SelectTrigger className={selectTrigger(!!errors.grade)} aria-label="پایهٔ تحصیلی">
                    <SelectValue placeholder="انتخاب کنید" />
                  </SelectTrigger>
                  <SelectContent>
                    {(form.stage ? gradesForStage(form.stage as (typeof STAGES)[number]) : ALL_GRADES).map((g) => (
                      <SelectItem key={g} value={g}>{g}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              <Field
                label="درس"
                required
                error={errors.subject}
                hint={form.subject === FEEDBACK_UNKNOWN_VALUE ? "بعداً بازخورد جامعه این را تعیین می‌کند؛ روی جزوه برچسب می‌خورد." : undefined}
              >
                <Select value={form.subject} onValueChange={(v) => set("subject", v)}>
                  <SelectTrigger className={selectTrigger(!!errors.subject)} aria-label="درس">
                    <SelectValue placeholder="انتخاب کنید" />
                  </SelectTrigger>
                  <SelectContent>
                    {SUBJECTS.map((s) => (
                      <SelectItem key={s} value={s}>{s}</SelectItem>
                    ))}
                    <SelectItem value={FEEDBACK_UNKNOWN_VALUE} className="font-black text-[#8a6a24]">
                      {PAMPHLET_UNKNOWN_LABEL}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </Field>

              <Field label="فصل (اختیاری)" hint="مثلاً: فصل ۳ — عبارت‌های جبری">
                <Input
                  value={form.chapter}
                  onChange={(e) => set("chapter", e.target.value)}
                  placeholder="نام فصل"
                  className="h-11 border-2 bg-card md:h-10"
                />
              </Field>

              <Field
                label="روش تدریس"
                required
                error={errors.teachingMethod}
                hint={form.teachingMethod === FEEDBACK_UNKNOWN_VALUE ? "بعداً بازخورد جامعه این را تعیین می‌کند." : undefined}
              >
                <Select value={form.teachingMethod} onValueChange={(v) => set("teachingMethod", v)}>
                  <SelectTrigger className={selectTrigger(!!errors.teachingMethod)} aria-label="روش تدریس">
                    <SelectValue placeholder="انتخاب کنید" />
                  </SelectTrigger>
                  <SelectContent>
                    {TEACHING_METHODS.map((m) => (
                      <SelectItem key={m} value={m}>{m}</SelectItem>
                    ))}
                    <SelectItem value={FEEDBACK_UNKNOWN_VALUE} className="font-black text-[#8a6a24]">
                      {PAMPHLET_UNKNOWN_LABEL}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </Field>

              <Field
                label="سطح جزوه"
                required
                error={errors.difficulty}
                hint={form.difficulty === FEEDBACK_UNKNOWN_VALUE ? "بعداً بازخورد جامعه این را تعیین می‌کند." : undefined}
              >
                <Select value={form.difficulty} onValueChange={(v) => set("difficulty", v)}>
                  <SelectTrigger className={selectTrigger(!!errors.difficulty)} aria-label="سطح جزوه">
                    <SelectValue placeholder="انتخاب کنید" />
                  </SelectTrigger>
                  <SelectContent>
                    {DIFFICULTIES.map((d) => (
                      <SelectItem key={d} value={d}>{d}</SelectItem>
                    ))}
                    <SelectItem value={FEEDBACK_UNKNOWN_VALUE} className="font-black text-[#8a6a24]">
                      {PAMPHLET_UNKNOWN_LABEL}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-5">
            <Field
              label="قالب محتوای جزوه"
              hint="Markdown پیشنهاد پیش‌فرض است. قالب انتخاب‌شده برای همین نسخه ذخیره می‌شود."
            >
              <Select
                value={form.format}
                onValueChange={(v) => set("format", v as PamphletFormat)}
              >
                <SelectTrigger className={selectTrigger()} aria-label="قالب محتوای جزوه">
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
            </Field>
            <ContentEditor
              value={form.content}
              onChange={(v) => set("content", v)}
              invalid={!!errors.content}
              format={form.format}
            />
          </div>
        )}
        {step === 1 &&
          (errors.content ? (
            <p className="mt-2 text-xs font-bold text-danger" role="alert">{errors.content}</p>
          ) : (
            <p className="mt-2 text-xs text-muted-foreground">
              حداقل {faNumber(PAMPHLET_CONTENT_MIN_LENGTH)} نویسه لازم است.
            </p>
          ))}

        {step === 1 && (
          <div className="mt-6 border-t-2 border-dashed border-border pt-5">
            <Label className="text-sm font-black">پیوست (اختیاری)</Label>
            <p className="mt-1 text-xs leading-6 text-muted-foreground">
              اگر جزوهٔ شما Word یا PDF است، فایلش را پیوست کنید تا دانلود و نمایش داده شود —
              محتوای متنی هنوز همان Markdown است. حداکثر ۲۰ مگابایت.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.doc,.md,.txt"
              className="sr-only"
              id="create-attachment"
              aria-label="انتخاب فایل پیوست"
              onChange={(e) => pickAttachment(e.target.files?.[0] ?? null)}
            />
            {attachment ? (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-2 border-edge bg-muted p-3">
                <Paperclip className="size-4 text-primary" aria-hidden="true" />
                <span className="min-w-0 break-all text-sm font-bold">{attachment.name}</span>
                <span className="text-xs text-muted-foreground">{faFileSize(attachment.size)}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => pickAttachment(null)}
                  className="ms-auto h-9 border-2 border-edge font-bold"
                >
                  <X className="size-4" aria-hidden="true" /> حذف
                </Button>
              </div>
            ) : (
              <label
                htmlFor="create-attachment"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files?.[0];
                  if (f) pickAttachment(f);
                }}
                className="mt-3 flex cursor-pointer flex-col items-center justify-center gap-1 border-2 border-dashed border-border bg-muted p-6 text-center transition-colors hover:border-primary hover:bg-primary/5"
              >
                <Upload className="size-5 text-muted-foreground" aria-hidden="true" />
                <span className="text-sm font-bold text-muted-foreground">
                  فایل را اینجا رها کنید یا برای انتخاب کلیک کنید
                </span>
                <span className="text-xs text-muted-foreground">PDF، Word، Markdown، متن</span>
              </label>
            )}
          </div>
        )}

        {step === 1 && (
          <div className="mt-6 border-t-2 border-dashed border-border pt-5">
            <Label className="text-sm font-black">استخراج متن از تصویر (OCR) — اختیاری</Label>
            <p className="mt-1 text-xs leading-6 text-muted-foreground">
              اگر جزوه را عکس گرفته‌اید، تصویر صفحه را اینجا انتخاب کنید؛ پس از انتشار، تبدیل
              متن و فرمول برای بازبینی آماده می‌شود. PNG، JPEG یا WebP، حداکثر ۱۰ مگابایت.
            </p>
            <input
              ref={ocrInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              id="create-ocr-image"
              aria-label="انتخاب تصویر صفحه برای OCR"
              onChange={(e) => pickOcrImage(e.target.files?.[0] ?? null)}
            />
            {ocrImage ? (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-2 border-edge bg-muted p-3">
                <FileScan className="size-4 text-primary" aria-hidden="true" />
                <span className="min-w-0 break-all text-sm font-bold">{ocrImage.name}</span>
                <span className="text-xs text-muted-foreground">{faFileSize(ocrImage.size)}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => pickOcrImage(null)}
                  className="ms-auto h-9 border-2 border-edge font-bold"
                >
                  <X className="size-4" aria-hidden="true" /> حذف
                </Button>
              </div>
            ) : (
              <label
                htmlFor="create-ocr-image"
                className="mt-3 flex cursor-pointer flex-col items-center justify-center gap-1 border-2 border-dashed border-border bg-muted p-6 text-center transition-colors hover:border-primary hover:bg-primary/5"
              >
                <FileScan className="size-5 text-muted-foreground" aria-hidden="true" />
                <span className="text-sm font-bold text-muted-foreground">
                  تصویر صفحه را انتخاب کنید
                </span>
                <span className="text-xs text-muted-foreground">PNG، JPEG، WebP</span>
              </label>
            )}
          </div>
        )}

        {step === 2 && (
          <div>
            <h2 className="font-black">بازبینی نهایی</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              همه‌چیز را یک بار مرور کنید؛ بعد از انتشار هم می‌توانید نسخهٔ جدید ثبت کنید.
            </p>
            <dl className="mt-6 border-2 border-edge">
              {(
                [
                  ["عنوان", form.title],
                  ["توضیحات", form.description || "—"],
                  ["مقطع", form.stage || "—"],
                  ["پایه", form.grade],
                  ["درس", form.subject === FEEDBACK_UNKNOWN_VALUE ? PAMPHLET_UNKNOWN_LABEL : form.subject],
                  ["فصل", form.chapter || "—"],
                  ["روش تدریس", form.teachingMethod === FEEDBACK_UNKNOWN_VALUE ? PAMPHLET_UNKNOWN_LABEL : form.teachingMethod],
                  ["سطح", form.difficulty === FEEDBACK_UNKNOWN_VALUE ? PAMPHLET_UNKNOWN_LABEL : form.difficulty],
                  ["قالب محتوا", PAMPHLET_FORMAT_LABELS[form.format]],
                ] as Array<[string, string]>
              ).map(([key, value], i) => (
                <div
                  key={key}
                  className={cn(
                    "grid grid-cols-[110px_1fr] gap-3 p-3 text-sm",
                    i > 0 && "border-t-2 border-border"
                  )}
                >
                  <dt className="font-black text-muted-foreground">{key}</dt>
                  <dd className="min-w-0 break-words font-medium">{value}</dd>
                </div>
              ))}
            </dl>

            <h3 className="mt-8 font-black">پیش‌نمایش محتوا</h3>
            <div className="oeg-scroll mt-3 max-h-96 overflow-y-auto border-2 border-edge bg-card p-4 md:p-6">
              <PamphletContent content={form.content} format={form.format} />
            </div>
          </div>
        )}
      </div>

      {/* nav buttons */}
      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        {step > 0 ? (
          <Button
            variant="outline"
            onClick={() => setStep((s) => s - 1)}
            className="h-11 border-2 border-edge font-bold hover:bg-muted md:h-10"
          >
            <ArrowRight className="size-4" aria-hidden="true" /> مرحلهٔ قبل
          </Button>
        ) : (
          <span />
        )}

        {step < 2 ? (
          <Button onClick={next} className="h-11 border-2 border-edge px-6 font-black md:h-10">
            مرحلهٔ بعد
          </Button>
        ) : (
          <Button
            onClick={() => void publish()}
            disabled={publishing}
            className="oeg-hard-shadow h-12 border-2 border-edge px-8 text-base font-black transition-all duration-150 active:translate-x-1 active:translate-y-1 active:shadow-none"
          >
            {publishing ? <Spinner /> : <Upload className="size-5" aria-hidden="true" />}
            انتشار جزوه
          </Button>
        )}
      </div>
    </div>
  );
}
