// Integration tests — ADR-0021 education stages
// Create: stage derives from grade when omitted, explicit stage is validated
// against the grade and persisted; lists filter by stage; legacy behavior is kept.
import { describe, test, expect } from "vitest";
import fs from "node:fs";
import { api, createPamphlet, registerUser } from "../helpers/server";

const baseUrl = () => fs.readFileSync("/tmp/oeg-test-url.txt", "utf8").trim();

type PamphletDetail = { id: string; stage: string; grade: string };
type PamphletList = { items: Array<{ id: string; stage: string }>; total: number };
type ErrorBody = { error: string };

function examPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    title: `آزمون مقطع ${Date.now()}-${Math.random().toString(36).slice(2)}`,
    grade: "دهم",
    subject: "ریاضی",
    published: true,
    questions: [
      { type: "MC", text: "حاصل ۲+۲ چیست؟", options: [{ text: "۳" }, { text: "۴" }], correctOptionIndex: 1 },
    ],
    ...overrides,
  };
}

describe("Education stages (ADR-0021)", () => {
  test("pamphlet: omitted stage is derived from the grade", async () => {
    const { cookie } = await registerUser(baseUrl());
    const id = await createPamphlet(baseUrl(), cookie, { grade: "دهم" });
    const detail = await api<PamphletDetail>(baseUrl(), `/api/v1/pamphlets/${id}`, { cookie });
    expect(detail.status).toBe(200);
    expect(detail.data.stage).toBe("متوسطه");
  });

  test("pamphlet: explicit stage is persisted and returned", async () => {
    const { cookie } = await registerUser(baseUrl());
    const id = await createPamphlet(baseUrl(), cookie, { grade: "کارشناسی", stage: "دانشگاهی" });
    const detail = await api<PamphletDetail>(baseUrl(), `/api/v1/pamphlets/${id}`, { cookie });
    expect(detail.data.stage).toBe("دانشگاهی");
    expect(detail.data.grade).toBe("کارشناسی");
  });

  test("pamphlet: stage/grade mismatch and unknown values are rejected", async () => {
    const { cookie } = await registerUser(baseUrl());
    const json = {
      title: "جزوهٔ نامعتبر",
      grade: "دهم",
      subject: "ریاضی",
      teachingMethod: "مفهومی",
      difficulty: "متوسط",
      content: "# عنوان\n\nمتن کافی برای اعتبارسنجی محتوا.",
    };
    const mismatch = await api<ErrorBody>(baseUrl(), "/api/v1/pamphlets", {
      method: "POST",
      cookie,
      json: { ...json, stage: "دانشگاهی" },
    });
    expect(mismatch.status).toBe(400);
    expect(mismatch.data.error).toBe("مقطع تحصیلی با پایهٔ تحصیلی هم‌خوانی ندارد");

    const badStage = await api<ErrorBody>(baseUrl(), "/api/v1/pamphlets", {
      method: "POST",
      cookie,
      json: { ...json, stage: "عالی" },
    });
    expect(badStage.status).toBe(400);
    expect(badStage.data.error).toBe("مقطع تحصیلی انتخاب‌شده معتبر نیست");

    const badGrade = await api<ErrorBody>(baseUrl(), "/api/v1/pamphlets", {
      method: "POST",
      cookie,
      json: { ...json, grade: "سیزدهم" },
    });
    expect(badGrade.status).toBe(400);
    expect(badGrade.data.error).toBe("پایه تحصیلی انتخاب‌شده معتبر نیست");
  });

  test("pamphlet list: stage filter combines with grade", async () => {
    const { cookie } = await registerUser(baseUrl());
    const id = await createPamphlet(baseUrl(), cookie, { grade: "کارشناسی", stage: "دانشگاهی" });

    const byStage = await api<PamphletList>(baseUrl(), "/api/v1/pamphlets?stage=%D8%AF%D8%A7%D9%86%D8%B4%DA%AF%D8%A7%D9%87%DB%8C", { cookie });
    expect(byStage.status).toBe(200);
    expect(byStage.data.items.length).toBeGreaterThan(0);
    expect(byStage.data.items.every((p) => p.stage === "دانشگاهی")).toBe(true);
    expect(byStage.data.items.some((p) => p.id === id)).toBe(true);

    const combined = await api<PamphletList>(
      baseUrl(),
      `/api/v1/pamphlets?stage=${encodeURIComponent("دانشگاهی")}&grade=${encodeURIComponent("کارشناسی")}`,
      { cookie }
    );
    expect(combined.data.items.some((p) => p.id === id)).toBe(true);

    const otherStage = await api<PamphletList>(
      baseUrl(),
      `/api/v1/pamphlets?stage=${encodeURIComponent("ابتدایی")}`,
      { cookie }
    );
    expect(otherStage.data.items.some((p) => p.id === id)).toBe(false);
  });

  test("exam: stage derives on create and filters the list", async () => {
    const { cookie } = await registerUser(baseUrl());
    const created = await api<{ id: string }>(baseUrl(), "/api/v1/exams", {
      method: "POST",
      cookie,
      json: examPayload({ grade: "کارشناسی", stage: "دانشگاهی" }),
    });
    expect(created.status).toBe(201);

    const list = await api<{ items: Array<{ id: string; stage: string }> }>(
      baseUrl(),
      `/api/v1/exams?stage=${encodeURIComponent("دانشگاهی")}`,
      { cookie }
    );
    expect(list.status).toBe(200);
    expect(list.data.items.every((e) => e.stage === "دانشگاهی")).toBe(true);
    expect(list.data.items.some((e) => e.id === created.data.id)).toBe(true);

    const derived = await api<{ id: string }>(baseUrl(), "/api/v1/exams", {
      method: "POST",
      cookie,
      json: examPayload({ grade: "هفتم" }),
    });
    expect(derived.status).toBe(201);
    const detail = await api<{ stage: string }>(baseUrl(), `/api/v1/exams/${derived.data.id}`, { cookie });
    expect(detail.data.stage).toBe("متوسطه");
  });

  test("exam update: stage-only change uses the stored grade, mismatch is rejected", async () => {
    const { cookie } = await registerUser(baseUrl());
    const created = await api<{ id: string }>(baseUrl(), "/api/v1/exams", {
      method: "POST",
      cookie,
      json: examPayload({ grade: "هفتم" }),
    });
    expect(created.status).toBe(201);

    const stageOnly = await api<Record<string, unknown>>(baseUrl(), `/api/v1/exams/${created.data.id}`, {
      method: "PATCH",
      cookie,
      json: { stage: "متوسطه" },
    });
    expect(stageOnly.status).toBe(200);

    const mismatch = await api<ErrorBody>(baseUrl(), `/api/v1/exams/${created.data.id}`, {
      method: "PATCH",
      cookie,
      json: { stage: "دانشگاهی" },
    });
    expect(mismatch.status).toBe(400);
    expect(mismatch.data.error).toBe("مقطع تحصیلی با پایهٔ تحصیلی هم‌خوانی ندارد");
  });
});
