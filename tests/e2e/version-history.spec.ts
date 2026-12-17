// P66 (PL-08) — the standalone version-history page lists versions with their
// approval state and compares two of them.
import { test, expect } from "@playwright/test";
import { DEMO_STUDENT, loginViaUI } from "./utils";

test("version history lists versions and compares two of them", async ({ page }) => {
  await loginViaUI(page, DEMO_STUDENT.email, DEMO_STUDENT.password);
  const v1 = `متن نسخهٔ اول ${Date.now()}`;
  const v2 = `متن نسخهٔ دوم ${Date.now()}`;

  const created = await page.request.post("/api/v1/pamphlets", {
    data: {
      title: `جزوهٔ تاریخچه ${Date.now()}`,
      grade: "دهم",
      subject: "ریاضی",
      teachingMethod: "مفهومی",
      difficulty: "متوسط",
      content: `## بخش اول\n\n${v1}\n\n${"متن پایه. ".repeat(20)}`,
    },
  });
  expect(created.status()).toBe(201);
  const { id } = (await created.json()) as { id: string };
  const published = await page.request.post(`/api/v1/pamphlets/${id}/versions`, {
    data: {
      content: `## بخش اول\n\n${v2}\n\n${"متن پایه. ".repeat(20)}`,
      changeSummary: "نسخهٔ دوم",
    },
  });
  expect(published.status()).toBe(201);

  await page.goto(`/#/pamphlet/${id}/history`);
  await expect(page.getByRole("heading", { level: 1, name: "تاریخچهٔ نسخه‌ها" })).toBeVisible({
    timeout: 20000,
  });
  const rows = page.getByRole("list", { name: "نسخه‌ها" }).getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("تأییدشده");

  await page.getByRole("button", { name: "مقایسه" }).click();
  await expect(page.getByText(/خط افزوده‌شده/)).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(/خط حذف‌شده/)).toBeVisible();
  await expect(page.getByText(v2).first()).toBeVisible();
  await expect(page.getByText(v1).first()).toBeVisible();
});
