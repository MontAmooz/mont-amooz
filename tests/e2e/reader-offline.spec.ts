// P64 (PL-14) — when the pamphlet API is unreachable, the reader falls back to
// its version-labelled cache instead of an error box or a blank page.
import { test, expect } from "@playwright/test";
import { DEMO_STUDENT, loginViaUI } from "./utils";

test("a cached pamphlet is shown with an offline label when the API fails", async ({ page }) => {
  await loginViaUI(page, DEMO_STUDENT.email, DEMO_STUDENT.password);

  const marker = `نشانهٔ کش ${Date.now()}`;
  const created = await page.request.post("/api/v1/pamphlets", {
    data: {
      title: `جزوهٔ کش ${Date.now()}`,
      grade: "دهم",
      subject: "ریاضی",
      teachingMethod: "مفهومی",
      difficulty: "متوسط",
      content: `## بخش اول\n\n${marker}\n\n${"متن برای ارتفاع. ".repeat(30)}`,
    },
  });
  expect(created.status()).toBe(201);
  const { id } = (await created.json()) as { id: string };

  // First visit fills the cache.
  await page.goto(`/#/pamphlet/${id}`);
  await expect(page.locator(".oeg-markdown")).toBeVisible({ timeout: 20000 });
  await expect(page.getByText(marker)).toBeVisible();

  // The shell still loads, but the detail API is unreachable.
  await page.route(`**/api/v1/pamphlets/${id}`, (route) => route.abort());
  await page.reload();

  await expect(page.getByText(/آفلاین · نسخهٔ/)).toBeVisible({ timeout: 20000 });
  await expect(page.getByText(/ممکن است این ذخیره‌شده جدیدترین نسخه نباشد/)).toBeVisible();
  await expect(page.getByText(marker)).toBeVisible();
});

test("the interactive version can be kept for offline and removed", async ({ page }) => {
  await loginViaUI(page, DEMO_STUDENT.email, DEMO_STUDENT.password);
  const created = await page.request.post("/api/v1/pamphlets", {
    data: {
      title: `جزوهٔ آفلاین ${Date.now()}`,
      grade: "دهم",
      subject: "ریاضی",
      teachingMethod: "مفهومی",
      difficulty: "متوسط",
      content: `## بخش\n\n${"متن برای ذخیرهٔ آفلاین. ".repeat(10)}`,
    },
  });
  const { id } = (await created.json()) as { id: string };
  await page.goto(`/#/pamphlet/${id}`);
  await expect(page.locator(".oeg-markdown")).toBeVisible({ timeout: 20000 });

  await page.getByRole("button", { name: "ذخیره برای آفلاین" }).click();
  await expect(page.getByText(/آفلاین · نسخهٔ/)).toBeVisible();
  await page.getByRole("button", { name: "حذف ذخیرهٔ آفلاین" }).click();
  await expect(page.getByRole("button", { name: "ذخیره برای آفلاین" })).toBeVisible();
});
