// P8 — mobile viewport: no horizontal overflow at 390×844, drawer + filters
// sheet (2 scenarios). PL-04 remainder: dark mobile shell — four-tab bottom
// nav (DD-0001 §3.3), dark canvas tokens, reader hides the nav, desktop ≥lg
// keeps the light palette and no bottom nav.
import { test, expect } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 } });

test("390px viewport has no horizontal scroll", async ({ page }) => {
  await page.goto("/");
  await page.locator('a[href^="#/pamphlet/"]').first().waitFor({ timeout: 20000 });
  const overflow = await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(2); // subpixel rounding tolerance
});

test("hamburger drawer and filters sheet open", async ({ page }) => {
  await page.goto("/");
  await page.locator('a[href^="#/pamphlet/"]').first().waitFor({ timeout: 20000 });

  // drawer (navbar sheet)
  await page.getByLabel("باز کردن منو").click();
  await expect(page.getByText("منوی ناوبری مُنت‌آموز")).toBeVisible({ timeout: 20000 });
  await page.keyboard.press("Escape");

  // filters sheet (browse section)
  await page.getByRole("button", { name: "فیلترها" }).first().click();
  const sheet = page.locator('[data-slot="sheet-content"], [role="dialog"]').last();
  await expect(sheet.getByRole("combobox").first()).toBeVisible({ timeout: 20000 });
});

// P91.1 — one navigation model per breakpoint: the drawer does not repeat the
// four bottom tabs below lg, and the search button opens a real search field.
test("drawer omits the bottom-tab destinations; search opens a search field", async ({ page }) => {
  await page.goto("/");
  await page.locator('a[href^="#/pamphlet/"]').first().waitFor({ timeout: 20000 });

  await page.getByLabel("باز کردن منو").click();
  const drawer = page.locator('[data-slot="sheet-content"]');
  await expect(drawer).toBeVisible({ timeout: 20000 });
  for (const href of ["#/", "#/library", "#/courses", "#/sessions"]) {
    await expect(drawer.locator(`a[href="${href}"]`)).toBeHidden();
  }
  for (const href of ["#/market", "#/exams", "#/lessons", "#/saved", "#/requests"]) {
    await expect(drawer.locator(`a[href="${href}"]`)).toBeVisible();
  }
  await page.keyboard.press("Escape");

  const searchButton = page.getByRole("banner").getByRole("button", { name: "جستجو", exact: true });
  await searchButton.click();
  await expect(page.locator('[data-slot="sheet-content"]')).toBeHidden();
  const field = page.locator("#mobile-search input[type=\"search\"]");
  await expect(field).toBeVisible();
  await expect(field).toBeFocused();
  await field.pressSequentially("حسابان", { delay: 50 });
  await field.press("Enter");
  await expect(page).toHaveURL(/q=%D8%AD%D8%B3%D8%A7%D8%A8%D8%A7%D9%86/);
  await expect(field).toBeHidden();
});

// P92.4 — direct entries for the hidden destinations in the single model, and
// the sign-in entry is first for a guest instead of the last drawer item.
test("drawer gives direct entries for saved, wallet and learning; guest signs in first", async ({ page }) => {
  test.setTimeout(120000);
  await page.goto("/");
  await page.locator('a[href^="#/pamphlet/"]').first().waitFor({ timeout: 20000 });

  await page.getByLabel("باز کردن منو").click();
  const drawer = page.locator('[data-slot="sheet-content"]');
  const signIn = drawer.getByRole("button", { name: "ورود | ثبت‌نام" });
  await expect(signIn).toBeVisible({ timeout: 20000 });
  // first interactive item in the drawer content
  const firstItem = await drawer.locator("a, button").first().evaluate((el) => el.textContent?.trim());
  expect(firstItem).toBe("ورود | ثبت‌نام");

  // register through the drawer, then skip the first-login welcome
  await signIn.click();
  await page.getByRole("tab", { name: "ثبت‌نام" }).click();
  const email = `mobile-nav-${Date.now()}@montamooz.ir`;
  await page.getByLabel("نام و نام‌خانوادگی").fill("کاربر ناوبری");
  await page.getByLabel("ایمیل").fill(email);
  await page.getByLabel("رمز عبور").fill("test-password-1234");
  await page.getByRole("button", { name: "ایجاد حساب کاربری" }).click();
  await expect(page).toHaveURL(/#\/welcome/, { timeout: 20000 });
  await page.getByRole("button", { name: "رد کردن" }).click();

  // the four hidden destinations: library is a bottom tab, the rest are direct drawer entries
  await page.getByRole("navigation", { name: "ناوبری موبایل" }).getByRole("link", { name: "کتابخانه", exact: true }).waitFor();
  await page.getByLabel("باز کردن منو").click();
  await expect(drawer.getByText("حساب من")).toBeVisible();
  for (const name of ["ذخیره‌شده‌ها", "پیشرفت من", "کیف پول", "یادگیری من"]) {
    await expect(drawer.getByRole("link", { name, exact: true })).toBeVisible();
  }
});

// P92.5 — the remaining small touch targets are at least 44×44px.
test("logo, drawer close, auth tabs, dialog close and request tabs are 44px targets", async ({ page }) => {
  test.setTimeout(120000);
  await page.goto("/");
  await page.locator('a[href^="#/pamphlet/"]').first().waitFor({ timeout: 20000 });

  const size = async (locator: import("@playwright/test").Locator) => {
    const box = await locator.boundingBox();
    expect(box, "target must have a box").not.toBeNull();
    return box!;
  };

  const logo = await size(page.getByRole("banner").getByLabel("مُنت‌آموز — صفحهٔ اصلی"));
  expect(logo.width).toBeGreaterThanOrEqual(44);
  expect(logo.height).toBeGreaterThanOrEqual(44);

  await page.getByLabel("باز کردن منو").click();
  const drawer = page.locator('[data-slot="sheet-content"]');
  const drawerClose = await size(drawer.getByRole("button", { name: "بستن" }));
  expect(drawerClose.width).toBeGreaterThanOrEqual(44);
  expect(drawerClose.height).toBeGreaterThanOrEqual(44);

  await drawer.getByRole("button", { name: "ورود | ثبت‌نام" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible({ timeout: 20000 });
  await page.waitForTimeout(400); // let the zoom-in animation settle before measuring
  for (const name of ["ورود", "ثبت‌نام"]) {
    const tab = await size(dialog.getByRole("tab", { name, exact: true }));
    expect(tab.height).toBeGreaterThanOrEqual(44);
  }
  const dialogClose = await size(dialog.getByRole("button", { name: "بستن" }));
  expect(dialogClose.width).toBeGreaterThanOrEqual(44);
  expect(dialogClose.height).toBeGreaterThanOrEqual(44);
  await dialog.getByRole("button", { name: "بستن" }).click();
  await expect(dialog).toBeHidden();

  await page.goto("/#/requests");
  await expect(page.getByRole("heading", { name: "پیشنهادهای اصلاح" })).toBeVisible({ timeout: 20000 });
  for (const name of ["همه", "باز", "پذیرفته‌شده", "ردشده"]) {
    const tab = await size(page.getByRole("tab", { name, exact: true }));
    expect(tab.height).toBeGreaterThanOrEqual(44);
  }
});

test("dark mobile shell: bottom nav with four tabs and dark canvas at 390px", async ({ page }) => {
  await page.goto("/");
  await page.locator('a[href^="#/pamphlet/"]').first().waitFor({ timeout: 20000 });

  const nav = page.getByRole("navigation", { name: "ناوبری موبایل" });
  await expect(nav).toBeVisible();
  for (const label of ["خانه", "کتابخانه", "دوره‌ها", "کلاس‌ها"]) {
    await expect(nav.getByRole("link", { name: label, exact: true })).toBeVisible();
  }
  await expect(nav.getByRole("link", { name: "خانه", exact: true })).toHaveAttribute("aria-current", "page");

  // DD-0001 §2.1 canvas token resolves on mobile (body bg comes from --background)
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe("rgb(11, 11, 11)");

  // Tapping کتابخانه navigates and moves the active pill (guest sees the auth box)
  await nav.getByRole("link", { name: "کتابخانه", exact: true }).click();
  await expect(page.getByText("برای دیدن کتابخانه وارد حساب کاربری شوید")).toBeVisible({ timeout: 20000 });
  await expect(nav.getByRole("link", { name: "کتابخانه", exact: true })).toHaveAttribute("aria-current", "page");
});

test("reader hides the bottom nav; desktop keeps light canvas and no bottom nav", async ({ page }) => {
  // P100 added the root error route chunks; the second cold navigation on the
  // local Next dev stack can take ~50s, so keep this test above the default 45s.
  test.setTimeout(90000);
  await page.goto("/");
  await page.locator('a[href^="#/pamphlet/"]').first().waitFor({ timeout: 20000 });
  await page.locator('a[href^="#/pamphlet/"]').first().click();
  await expect(page.getByRole("navigation", { name: "ناوبری موبایل" })).toBeHidden({ timeout: 20000 });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await page.locator('a[href^="#/pamphlet/"]').first().waitFor({ timeout: 20000 });
  await expect(page.getByRole("navigation", { name: "ناوبری موبایل" })).toBeHidden();
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe("rgb(255, 255, 255)");
});
