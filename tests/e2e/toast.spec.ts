// P101 — pixel toast skin: tilted frame, progress strip and a labelled close button.
import { test, expect } from "@playwright/test";
import { DEMO_FOUNDER, loginViaUI } from "./utils";

test("welcome toast shows the pixel skin and closes from its labelled button", async ({ page }) => {
  test.setTimeout(90000);
  await page.goto("/");
  await loginViaUI(page, DEMO_FOUNDER.email, DEMO_FOUNDER.password);

  const toast = page.locator(".toast-px-tilt").filter({ hasText: "خوش آمدید" }).first();
  await expect(toast).toBeVisible({ timeout: 10000 });
  await expect(toast.locator(".toast-progress")).toHaveCount(1);

  const close = toast.getByRole("button", { name: "بستن نوتیفیکیشن" });
  await expect(close).toBeVisible();
  await close.click();
  await expect(toast).toBeHidden({ timeout: 5000 });
});
