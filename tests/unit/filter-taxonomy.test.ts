// Unit tests — src/components/edu/filter-taxonomy.ts (P78 grade→subject cascade mapping)
import { describe, test, expect } from "vitest";
import { GRADES, SUBJECTS } from "@/lib/constants";
import {
  STAGES,
  stageForGrade,
  subjectsForGrade,
  isSubjectAllowedForGrade,
  gradeCascadeNote,
} from "@/components/edu/filter-taxonomy";

describe("filter-taxonomy stage mapping", () => {
  test("the six app grades are متوسطه; unknown grades have no stage", () => {
    expect(GRADES.every((g) => stageForGrade(g) === "متوسطه")).toBe(true);
    expect(STAGES).toEqual(["ابتدایی", "متوسطه", "دانشگاهی"]);
    expect(stageForGrade(undefined)).toBeUndefined();
    expect(stageForGrade("پیش‌دانشگاهی")).toBeUndefined();
  });

  test("every subject is reachable for at least one grade", () => {
    for (const s of SUBJECTS) {
      expect(GRADES.some((g) => isSubjectAllowedForGrade(s, g))).toBe(true);
    }
  });

  test("middle school uses علوم; high school splits the sciences", () => {
    expect(isSubjectAllowedForGrade("علوم", "نهم")).toBe(true);
    expect(isSubjectAllowedForGrade("فیزیک", "نهم")).toBe(false);
    expect(isSubjectAllowedForGrade("فیزیک", "دهم")).toBe(true);
    expect(isSubjectAllowedForGrade("حسابان", "هفتم")).toBe(false);
    expect(isSubjectAllowedForGrade("حسابان", "دوازدهم")).toBe(true);
    // shared subjects stay available in every grade
    expect(isSubjectAllowedForGrade("ریاضی", "هفتم")).toBe(true);
    expect(isSubjectAllowedForGrade("دینی", "هفتم")).toBe(true);
    expect(isSubjectAllowedForGrade("دینی", undefined)).toBe(true);
  });

  test("stage subject sets and the consequence note", () => {
    expect(subjectsForGrade()).toEqual(SUBJECTS);
    expect(subjectsForGrade("نهم")).not.toContain("شیمی");
    expect(subjectsForGrade("نهم")).toContain("ادبیات فارسی");
    expect(subjectsForGrade("یازدهم")).toEqual(SUBJECTS);
    expect(gradeCascadeNote("هفتم")).toContain("متوسطه (دورهٔ اول)");
    expect(gradeCascadeNote("دهم")).toContain("متوسطه (دورهٔ دوم)");
    expect(gradeCascadeNote(undefined)).toBeUndefined();
  });
});
