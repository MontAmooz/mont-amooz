// Unit tests — src/components/edu/filter-taxonomy.ts (P78 grade→subject cascade mapping)
import { describe, test, expect } from "vitest";
import { SUBJECTS } from "@/lib/constants";
import {
  STAGES,
  stageForGrade,
  subjectsForGrade,
  isSubjectAllowedForGrade,
  gradeCascadeNote,
} from "@/components/edu/filter-taxonomy";

// the six متوسطه grades; GRADES itself is ALL_GRADES (ADR-0021)
const CURRENT_GRADES = ["هفتم", "هشتم", "نهم", "دهم", "یازدهم", "دوازدهم"] as const;
const MIDDLE_SCHOOL_SUBJECTS = [
  "ریاضی",
  "علوم",
  "ادبیات فارسی",
  "عربی",
  "دینی",
  "زبان انگلیسی",
  "تاریخ",
  "جغرافیا",
];

describe("filter-taxonomy stage mapping", () => {
  test("grades map to their stage; unknown grades have no stage", () => {
    expect(CURRENT_GRADES.every((g) => stageForGrade(g) === "متوسطه")).toBe(true);
    expect(stageForGrade("دوم")).toBe("ابتدایی");
    expect(stageForGrade("کارشناسی")).toBe("دانشگاهی");
    expect(STAGES).toEqual(["ابتدایی", "متوسطه", "دانشگاهی"]);
    expect(stageForGrade(undefined)).toBeUndefined();
    expect(stageForGrade("پیش‌دانشگاهی")).toBeUndefined();
  });

  test("elementary grades get the basic subject set", () => {
    expect(subjectsForGrade("دوم")).toEqual(["ریاضی", "علوم", "ادبیات فارسی", "دینی", "زبان انگلیسی"]);
    expect(isSubjectAllowedForGrade("حسابان", "دوم")).toBe(false);
    expect(isSubjectAllowedForGrade("ریاضی", "دوم")).toBe(true);
  });

  test("every subject is reachable for at least one current grade", () => {
    for (const s of SUBJECTS) {
      expect(CURRENT_GRADES.some((g) => isSubjectAllowedForGrade(s, g))).toBe(true);
    }
  });

  test("middle school offers exactly the علوم set; high school keeps every subject", () => {
    for (const g of ["هفتم", "هشتم", "نهم"]) {
      expect(subjectsForGrade(g)).toEqual(MIDDLE_SCHOOL_SUBJECTS);
    }
    for (const g of ["دهم", "یازدهم", "دوازدهم"]) {
      expect(subjectsForGrade(g)).toEqual(SUBJECTS);
    }
    expect(isSubjectAllowedForGrade("فیزیک", "نهم")).toBe(false);
    expect(isSubjectAllowedForGrade("فیزیک", "دهم")).toBe(true);
    expect(isSubjectAllowedForGrade("دینی", "هفتم")).toBe(true);
    expect(isSubjectAllowedForGrade("دینی", undefined)).toBe(true);
  });

  test("stage subject sets and the consequence note", () => {
    expect(subjectsForGrade()).toEqual(SUBJECTS);
    expect(gradeCascadeNote("هفتم")).toContain("متوسطه (دورهٔ اول)");
    expect(gradeCascadeNote("دهم")).toContain("متوسطه (دورهٔ دوم)");
    expect(gradeCascadeNote(undefined)).toBeUndefined();
  });
});
