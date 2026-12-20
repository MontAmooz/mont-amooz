// P78/P77 — grade ↔ subject compatibility for the landing filters.
// Stages and stage↔grade mapping come from the shared taxonomy (ADR-0021).
// In متوسطه first cycle (هفتم–نهم) the split sciences are taught under علوم,
// so that is the only science subject offered; the second cycle keeps every
// subject because رشته is not modelled yet.

import { STAGES, SUBJECTS, stageForGrade as stageOfGrade, type Stage } from "@/lib/constants";

export { STAGES };
export type { Stage };

/** متوسطه اول: علوم جای فیزیک/شیمی/زیست‌شناسی/هندسه/حسابان/آمار. */
const MIDDLE_SCHOOL_GRADES: readonly string[] = ["هفتم", "هشتم", "نهم"];
const MIDDLE_SCHOOL_SUBJECTS: readonly string[] = [
  "ریاضی",
  "علوم",
  "ادبیات فارسی",
  "عربی",
  "دینی",
  "زبان انگلیسی",
  "تاریخ",
  "جغرافیا",
];

const STAGE_SUBJECTS: Partial<Record<Stage, readonly string[]>> = {
  ابتدایی: ["ریاضی", "علوم", "ادبیات فارسی", "دینی", "زبان انگلیسی"],
};

export function stageForGrade(grade?: string): Stage | undefined {
  if (!grade) return undefined;
  return stageOfGrade(grade) ?? undefined;
}

export function subjectsForGrade(grade?: string): string[] {
  if (!grade) return [...SUBJECTS];
  const stage = stageForGrade(grade);
  if (!stage) return [...SUBJECTS];
  if (stage === "متوسطه" && MIDDLE_SCHOOL_GRADES.includes(grade)) {
    return [...MIDDLE_SCHOOL_SUBJECTS];
  }
  const stageSubjects = STAGE_SUBJECTS[stage];
  return stageSubjects ? [...stageSubjects] : [...SUBJECTS];
}

export function isSubjectAllowedForGrade(subject: string, grade?: string): boolean {
  if (!grade) return true;
  return subjectsForGrade(grade).includes(subject);
}

/** Consequence note under the grade control, e.g.
 * «مقطع: متوسطه (دورهٔ اول) — درس‌های مرتبط: …» */
export function gradeCascadeNote(grade?: string): string | undefined {
  if (!grade) return undefined;
  const stage = stageForGrade(grade);
  if (!stage) return undefined;
  const cycle =
    stage === "متوسطه"
      ? MIDDLE_SCHOOL_GRADES.includes(grade)
        ? " (دورهٔ اول)"
        : " (دورهٔ دوم)"
      : "";
  return `مقطع: ${stage}${cycle} — درس‌های مرتبط: ${subjectsForGrade(grade).join("، ")}`;
}
