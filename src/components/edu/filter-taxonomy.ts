// P78 — grade/stage ↔ subject compatibility for the landing filters.
// Aligned with the ADR-0021 stage model (ابتدایی/متوسطه/دانشگاهی): the six
// grades in this app are متوسطه. Within متوسطه, علوم covers physics/chemistry/
// biology in the first cycle (هفتم–نهم) and splits into separate subjects in
// the second cycle (دهم–دوازدهم) — matching the seeded content.
// The stage structure is exported so the education-stages branch can add a
// «مقطع» group above grade without rewriting the mapping.

import { SUBJECTS } from "@/lib/constants";

export const STAGES = ["ابتدایی", "متوسطه", "دانشگاهی"] as const;
export type Stage = (typeof STAGES)[number];

const STAGE_GRADES: Record<Stage, readonly string[]> = {
  ابتدایی: [],
  متوسطه: ["هفتم", "هشتم", "نهم", "دهم", "یازدهم", "دوازدهم"],
  دانشگاهی: [],
};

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

export function stageForGrade(grade?: string): Stage | undefined {
  if (!grade) return undefined;
  return STAGES.find((stage) => STAGE_GRADES[stage].includes(grade));
}

export function subjectsForGrade(grade?: string): string[] {
  if (!grade) return [...SUBJECTS];
  const stage = stageForGrade(grade);
  if (!stage) return [...SUBJECTS];
  if (stage === "متوسطه" && MIDDLE_SCHOOL_GRADES.includes(grade)) {
    return [...MIDDLE_SCHOOL_SUBJECTS];
  }
  return [...SUBJECTS];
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
  const cycle = MIDDLE_SCHOOL_GRADES.includes(grade) ? " (دورهٔ اول)" : " (دورهٔ دوم)";
  return `مقطع: ${stage}${cycle} — درس‌های مرتبط: ${subjectsForGrade(grade).join("، ")}`;
}
