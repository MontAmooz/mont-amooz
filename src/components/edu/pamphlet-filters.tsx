"use client";

// P78 — landing filter panel (desktop sidebar + mobile sheet share this).
// Compact grouped pills/chips; grade → subject cascade (filter-taxonomy).

import { useEffect, useId, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { HomeParams } from "./router";
import {
  ALL_GRADES,
  DIFFICULTIES,
  SORT_OPTIONS,
  STAGES,
  SUBJECTS,
  TEACHING_METHODS,
  gradesForStage,
  isStage,
} from "@/lib/constants";
import { faNumber } from "@/lib/format";
import {
  gradeCascadeNote,
  isSubjectAllowedForGrade,
  subjectsForGrade,
} from "./filter-taxonomy";

interface Option {
  value: string;
  label: string;
  disabled?: boolean;
  title?: string;
}

interface FilterGroupProps {
  label: string;
  value?: string;
  /** برچسب نمایشی مقدار فعال در سرگروه (پیش‌فرض خودِ مقدار). */
  valueLabel?: string;
  options: Option[];
  onPick: (value: string | undefined) => void;
  helper?: string;
}

// P91.7 — each filter group is a collapsible disclosure: closed unless it has
// an active value (or the user opened it in this session).
function FilterGroup({ label, value, valueLabel, options, onPick, helper }: FilterGroupProps) {
  const labelId = useId();
  const helperId = useId();
  const contentId = useId();
  const [openOverride, setOpenOverride] = useState<boolean | null>(null);
  const open = openOverride ?? Boolean(value);

  const pick = (next: string | undefined) => {
    if (openOverride === null) setOpenOverride(true);
    onPick(next);
  };

  return (
    <div className="border-2 border-border bg-card" role="group" aria-labelledby={labelId}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => setOpenOverride(!open)}
        className="flex min-h-11 w-full items-center justify-between gap-2 px-3 text-xs font-bold text-muted-foreground transition-colors hover:text-foreground"
      >
        <span id={labelId}>{label}</span>
        <span className="flex items-center gap-1.5">
          {value && <span className="text-foreground">{valueLabel ?? value}</span>}
          <ChevronDown
            className={cn("size-4 transition-transform", open && "rotate-180")}
            aria-hidden="true"
          />
        </span>
      </button>
      {open ? (
        <div id={contentId} className="space-y-2 border-t-2 border-border p-3">
          {value && (
            <button
              type="button"
              onClick={() => pick(undefined)}
              aria-label={`پاک کردن فیلتر ${label}`}
              className="min-h-11 px-1 text-xs font-bold text-muted-foreground transition-colors hover:text-danger"
            >
              پاک کردن
            </button>
          )}
          <div className="flex flex-wrap gap-1.5">
            {options.map((o) => {
              const active = value === o.value;
              return (
                <button
                  key={o.value}
                  type="button"
                  aria-pressed={active}
                  disabled={o.disabled}
                  title={o.title}
                  aria-describedby={o.disabled && helper ? helperId : undefined}
                  onClick={() => pick(o.value)}
                  className={cn(
                    "min-h-11 border-2 px-3 py-1 text-sm font-bold transition-colors",
                    active
                      ? "border-edge bg-gold text-[#0B0B0B]"
                      : "border-border bg-card text-muted-foreground hover:border-edge hover:bg-muted",
                    o.disabled && "cursor-not-allowed opacity-40"
                  )}
                >
                  {o.label}
                </button>
              );
            })}
          </div>
          {helper ? (
            <p id={helperId} className="text-xs leading-5 text-muted-foreground">
              {helper}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function SortControl({
  value,
  onChange,
}: {
  value?: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-2">
      <span className="text-xs font-bold text-muted-foreground">مرتب‌سازی</span>
      <Select value={value ?? "newest"} onValueChange={(v) => onChange(v)}>
        <SelectTrigger
          className="h-11 w-full border-2 border-border bg-card font-medium hover:border-edge"
          aria-label="مرتب‌سازی"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {SORT_OPTIONS.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function FiltersPanel({
  params,
  onSet,
  onGrade,
  onStage,
  onClear,
  total,
}: {
  params: HomeParams;
  onSet: (key: keyof HomeParams, value: string | undefined) => void;
  /** grade changes in one navigation, dropping an incompatible subject */
  onGrade: (grade: string | undefined) => void;
  /** stage changes in one navigation, dropping an incompatible grade */
  onStage: (stage: string | undefined) => void;
  onClear: () => void;
  /** undefined while the first list request is in flight */
  total?: number;
}) {
  // persists only while the grade that caused it stays selected
  const [cascadeNotice, setCascadeNotice] = useState<{ text: string; grade: string } | null>(null);

  const effectiveSubject =
    params.subject && isSubjectAllowedForGrade(params.subject, params.grade)
      ? params.subject
      : undefined;

  // deep links can carry an incompatible grade+subject pair; clean it silently
  useEffect(() => {
    if (params.subject && params.grade && !isSubjectAllowedForGrade(params.subject, params.grade)) {
      onSet("subject", undefined);
    }
  }, [params.grade, params.subject, onSet]);

  const pick = (key: keyof HomeParams, value: string | undefined) => {
    setCascadeNotice(null);
    if (key === "grade") {
      const next = value === params.grade ? undefined : value;
      if (next && params.subject && !isSubjectAllowedForGrade(params.subject, next)) {
        setCascadeNotice({
          text: `درس «${params.subject}» با پایهٔ «${next}» سازگار نیست و حذف شد.`,
          grade: next,
        });
      }
      onGrade(next);
      return;
    }
    if (value === undefined || value === params[key]) {
      onSet(key, undefined);
    } else {
      onSet(key, value);
    }
  };

  const gradeOptions = (
    params.stage && isStage(params.stage) ? gradesForStage(params.stage) : ALL_GRADES
  ).map((g) => ({ value: g, label: g }));
  const subjectOptions: Option[] = SUBJECTS.map((s) => {
    const allowed = isSubjectAllowedForGrade(s, params.grade);
    return {
      value: s,
      label: s,
      disabled: !allowed,
      title: allowed ? undefined : `این درس با پایه ${params.grade} سازگار نیست`,
    };
  });
  const methodOptions = TEACHING_METHODS.map((m) => ({ value: m, label: m }));
  const difficultyOptions = DIFFICULTIES.map((d) => ({ value: d, label: d }));

  // active summary sentence, e.g. «پایه دهم · ریاضی · مفهومی»
  const summaryParts: string[] = [];
  if (params.q) summaryParts.push(`جستجو: «${params.q}»`);
  if (params.stage) summaryParts.push(`مقطع ${params.stage}`);
  if (params.grade) summaryParts.push(`پایه ${params.grade}`);
  if (effectiveSubject) summaryParts.push(effectiveSubject);
  if (params.method) summaryParts.push(params.method);
  if (params.difficulty) summaryParts.push(params.difficulty);
  const summary = summaryParts.join(" · ");

  return (
    <div className="space-y-5">
      {/* active summary: current choices + result count */}
      <div className="border-2 border-border bg-card p-3">
        <p className="text-sm font-black" aria-live="polite">
          {summary || "هیچ فیلتری انتخاب نشده"}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          نتایج: {total === undefined ? "…" : faNumber(total)} جزوه
        </p>
      </div>

      {cascadeNotice && cascadeNotice.grade === params.grade ? (
        <p
          role="status"
          className="border-2 border-danger/40 bg-danger/5 p-2 text-xs font-bold text-danger"
        >
          {cascadeNotice.text}
        </p>
      ) : null}

      {/* stage — top-level filter, narrows the grade options */}
      <FilterGroup
        label="مقطع تحصیلی"
        value={params.stage}
        options={STAGES.map((st) => ({ value: st, label: st }))}
        onPick={(v) => onStage(v === params.stage ? undefined : v)}
      />

      {/* grade — downstream of stage */}
      <FilterGroup
        label="پایهٔ تحصیلی"
        value={params.grade}
        options={gradeOptions}
        onPick={(v) => pick("grade", v)}
        helper={gradeCascadeNote(params.grade)}
      />

      {/* subject — downstream of grade (cascaded options) */}
      <FilterGroup
        label="درس"
        value={effectiveSubject}
        options={subjectOptions}
        onPick={(v) => pick("subject", v)}
        helper={
          params.grade
            ? `درس‌های سازگار با پایه ${params.grade}: ${faNumber(subjectsForGrade(params.grade).length)} از ${faNumber(SUBJECTS.length)}`
            : undefined
        }
      />

      {/* method + difficulty — independent compact pill groups */}
      <FilterGroup
        label="روش تدریس"
        value={params.method}
        options={methodOptions}
        onPick={(v) => pick("method", v)}
      />
      <FilterGroup
        label="سطح جزوه"
        value={params.difficulty}
        options={difficultyOptions}
        onPick={(v) => pick("difficulty", v)}
      />

      {/* ADR-0026 — فیلتر ویژهٔ جزوه‌های «نمی‌دانم» (جامعه تصمیم می‌گیرد) */}
      <FilterGroup
        label="در انتظار تشخیص جامعه"
        value={params.awaitingCommunity}
        valueLabel="فعال"
        options={[{ value: "1", label: "فقط جزوه‌هایی که درس یا سطح یا روش‌شان «نمی‌دانم» است" }]}
        onPick={(v) => onSet("awaitingCommunity", v === params.awaitingCommunity ? undefined : v)}
      />

      {/* sort — compact control */}
      <SortControl value={params.sort} onChange={(v) => onSet("sort", v)} />

      <Button
        variant="outline"
        className="h-11 w-full border-2 border-edge font-bold hover:bg-muted md:h-10"
        onClick={() => {
          setCascadeNotice(null);
          onClear();
        }}
      >
        <X className="size-4" aria-hidden="true" /> حذف فیلترها
      </Button>
    </div>
  );
}
