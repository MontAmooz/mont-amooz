// Unit tests — ADR-0021 education-stages taxonomy (src/lib/constants.ts)
import { describe, test, expect } from "vitest";
import {
  ALL_GRADES,
  DEFAULT_STAGE,
  GRADES,
  GRADES_BY_STAGE,
  STAGES,
  gradesForStage,
  isStage,
  isValidStageGrade,
  resolveStageForGrade,
  stageForGrade,
} from "@/lib/constants";

describe("education stages taxonomy (ADR-0021)", () => {
  test("three stages with their Persian grade lists", () => {
    expect(STAGES).toEqual(["ابتدایی", "متوسطه", "دانشگاهی"]);
    expect(GRADES_BY_STAGE.ابتدایی).toEqual(["اول", "دوم", "سوم", "چهارم", "پنجم", "ششم"]);
    expect(GRADES_BY_STAGE.متوسطه).toEqual(["هفتم", "هشتم", "نهم", "دهم", "یازدهم", "دوازدهم"]);
    expect(GRADES_BY_STAGE.دانشگاهی).toEqual(["کارشناسی", "کارشناسی ارشد", "دکتری"]);
    expect(ALL_GRADES).toHaveLength(15);
    expect(GRADES).toBe(ALL_GRADES); // legacy export keeps every consumer working
  });

  test("stageForGrade maps each grade to exactly one stage", () => {
    expect(stageForGrade("چهارم")).toBe("ابتدایی");
    expect(stageForGrade("هفتم")).toBe("متوسطه");
    expect(stageForGrade("دوازدهم")).toBe("متوسطه");
    expect(stageForGrade("کارشناسی")).toBe("دانشگاهی");
    expect(stageForGrade("سیزدهم")).toBeNull();
    for (const stage of STAGES) {
      for (const grade of gradesForStage(stage)) {
        expect(stageForGrade(grade)).toBe(stage);
      }
    }
  });

  test("isStage and isValidStageGrade reject unknown values", () => {
    expect(isStage("متوسطه")).toBe(true);
    expect(isStage("متوسط")).toBe(false);
    expect(isStage(undefined)).toBe(false);
    expect(isValidStageGrade("متوسطه", "دهم")).toBe(true);
    expect(isValidStageGrade("ابتدایی", "دهم")).toBe(false);
    expect(isValidStageGrade("دانشگاهی", "کارشناسی")).toBe(true);
  });

  test("resolveStageForGrade derives when omitted and validates mismatches", () => {
    expect(resolveStageForGrade("دهم", undefined)).toBe("متوسطه");
    expect(resolveStageForGrade("دهم", "")).toBe("متوسطه");
    expect(resolveStageForGrade("کارشناسی", "دانشگاهی")).toBe("دانشگاهی");
    expect(resolveStageForGrade("دهم", "متوسطه")).toBe("متوسطه");
    expect(resolveStageForGrade("دهم", "دانشگاهی")).toBe(
      "مقطع تحصیلی با پایهٔ تحصیلی هم‌خوانی ندارد"
    );
    expect(resolveStageForGrade("دهم", "عالی")).toBe("مقطع تحصیلی انتخاب‌شده معتبر نیست");
    expect(resolveStageForGrade("سیزدهم", undefined)).toBe("پایهٔ تحصیلی انتخاب‌شده معتبر نیست");
    expect(DEFAULT_STAGE).toBe("متوسطه");
  });
});
