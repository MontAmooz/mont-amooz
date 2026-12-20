"use client";

// P78 — landing filter panel (desktop sidebar + mobile sheet share this).
// Compact grouped pills/chips; grade → subject cascade (filter-taxonomy).

import { useEffect } from "react";
import { X } from "lucide-react";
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
import { GRADES, SORT_OPTIONS, SUBJECTS, TEACHING_METHODS, DIFFICULTIES } from "@/lib/constants";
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
  options: Option[];
  onPick: (value: string | undefined) => void;
  helper?: string;
}

function FilterGroup({ label, value, options, onPick, helper }: FilterGroupProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="oeg-mono text-xs font-bold text-muted-foreground">{label}</span>
        {value && (
          <button
            type="button"
            onClick={() => onPick(undefined)}
            className="min-h-11 text-xs font-bold text-muted-foreground transition-colors hover:text-danger"
          >
            خالی
          </button>
        )}
      </div>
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
              onClick={() => onPick(o.value)}
              className={cn(
                "min-h-11 border-2 px-3 py-1 text-sm font-bold transition-colors",
                active
                  ? "border-edge bg-gold text-white max-lg:text-[#0B0B0B]"
                  : "border-border bg-card text-muted-foreground hover:border-edge hover:bg-muted",
                o.disabled && "cursor-not-allowed opacity-40"
              )}
            >
              {o.label}
            </button>
          );
        })}
      </div>
      {helper ? <p className="text-xs leading-5 text-muted-foreground">{helper}</p> : null}
    </div>
  );
}

function SortControl({
  value,
  onChange,
}: {
  value?: string;
  onChange: (value: string | undefined) => void;
}) {
  return (
    <div className="space-y-2">
      <span className="oeg-mono text-xs font-bold text-muted-foreground">مرتب‌سازی</span>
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
  onClear,
  total,
}: {
  params: HomeParams;
  onSet: (key: keyof HomeParams, value: string | undefined) => void;
  onClear: () => void;
  total: number;
}) {
  // grade → subject cascade: a subject that the current grade does not allow
  // is dropped (the effect below navigates without it).
  const effectiveSubject =
    params.subject && isSubjectAllowedForGrade(params.subject, params.grade)
      ? params.subject
      : undefined;
  const incompatibleSubject =
    params.subject && params.grade && !isSubjectAllowedForGrade(params.subject, params.grade)
      ? params.subject
      : undefined;

  useEffect(() => {
    if (params.subject && params.grade && !isSubjectAllowedForGrade(params.subject, params.grade)) {
      onSet("subject", undefined);
    }
  }, [params.grade, params.subject, onSet]);

  const pick = (key: keyof HomeParams, value: string | undefined) => {
    if (value === undefined || value === params[key]) {
      onSet(key, undefined);
    } else {
      onSet(key, value);
    }
  };

  const gradeOptions = GRADES.map((g) => ({ value: g, label: g }));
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
  if (params.grade) summaryParts.push(`پایه ${params.grade}`);
  if (effectiveSubject) summaryParts.push(effectiveSubject);
  if (params.method) summaryParts.push(params.method);
  const summary = summaryParts.join(" · ");

  return (
    <div className="space-y-5">
      {/* active summary: current choices + result count */}
      <div className="border-2 border-border bg-card p-3">
        <p className="text-sm font-black" aria-live="polite">
          {summary || "همهٔ فیلترها خالی"}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          نتایج: {faNumber(total)} جزوه
        </p>
      </div>

      {/* grade — upstream filter */}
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
            ? `درس‌های سازگار با پایه ${params.grade}: ${subjectsForGrade(params.grade).length} از ${SUBJECTS.length}`
            : undefined
        }
      />

      {incompatibleSubject ? (
        <p className="border-2 border-danger/40 bg-danger/5 p-2 text-xs font-bold text-danger">
          انتخاب درس {incompatibleSubject} با پایه {params.grade} سازگار نیست؛ حذف شد.
        </p>
      ) : null}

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

      {/* sort — compact control */}
      <SortControl value={params.sort} onChange={(v) => pick("sort", v)} />

      <Button
        variant="outline"
        className="h-11 w-full border-2 border-edge font-bold hover:bg-muted md:h-10"
        onClick={onClear}
      >
        <X className="size-4" aria-hidden="true" /> حذف فیلترها
      </Button>
    </div>
  );
}
