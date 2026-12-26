// P8 — auth: register, login, wrong password, logout (4 scenarios).
import { test, expect } from "@playwright/test";
import { DEMO_FOUNDER, loginViaUI } from "./utils";

test("register creates a session (logged-in header appears)", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "ورود | ثبت‌نام" }).first().click();
  await page.getByRole("tab", { name: "ثبت‌نام" }).click();

  const email = `e2e-${Date.now()}-${Math.random().toString(36).slice(2)}@montamooz.ir`;
  await page.locator("#reg-name").fill("کاربر E2E");
  await page.locator("#reg-email").fill(email);
  await page.locator("#reg-password").fill("e2e-password-1234");
  await page.getByRole("button", { name: "ایجاد حساب کاربری" }).click();

  await expect(page.getByLabel("حساب کاربری")).toBeVisible({ timeout: 20000 });
});

test("login with demo founder works", async ({ page }) => {
  await loginViaUI(page, DEMO_FOUNDER.email, DEMO_FOUNDER.password);
  await expect(page.getByLabel("حساب کاربری")).toContainText("محمدرضا منتجبی");
});

test("wrong password shows the server error", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "ورود | ثبت‌نام" }).first().click();
  await page.getByLabel("ایمیل").fill(DEMO_FOUNDER.email);
  await page.getByLabel("رمز عبور").fill("definitely-wrong");
  await page.getByRole("button", { name: "ورود به حساب" }).click();
  await expect(page.getByRole("alert")).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole("alert")).toContainText(/رمز|نادرست|اشتباه/);
});

// P92.6 — a gated action resumes after login and wins over the first-login welcome.
test("login from the upload wall opens the wizard instead of the welcome", async ({ page }) => {
  test.setTimeout(120000);
  await page.goto("/");
  await page.evaluate(() => window.localStorage.clear());
  await page.getByRole("button", { name: "بارگذاری جزوه" }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible({ timeout: 20000 });
  await expect(dialog.getByText("برای بارگذاری جزوه ابتدا وارد حساب کاربری شوید.")).toBeVisible();
  await dialog.getByRole("tab", { name: "ثبت‌نام" }).click();
  await dialog.getByLabel("نام و نام‌خانوادگی").fill("کاربر بازگشت");
  await dialog.getByLabel("ایمیل").fill(`resume-e2e-${Date.now()}@montamooz.ir`);
  await dialog.getByLabel("رمز عبور").fill("test-password-1234");
  await dialog.getByRole("button", { name: "ایجاد حساب کاربری" }).click();
  await expect(page).toHaveURL(/#\/create/, { timeout: 20000 });
  await expect(page.getByText("به مُنت‌آموز خوش آمدید")).toHaveCount(0);
});

// P92.9 — the sample-account hint follows the server flag; the register tab
// links to the privacy policy and the terms.
test("demo credentials show only with the flag on; register links to privacy and terms", async ({ page }) => {
  // the e2e stack sets DEMO_CREDENTIALS=1 (tests/e2e/server-main.ts)
  await page.goto("/");
  await page.getByRole("button", { name: "ورود | ثبت‌نام" }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible({ timeout: 20000 });
  await expect(dialog.getByText("حساب نمونه برای تست:")).toBeVisible({ timeout: 10000 });
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  // flag off: a stack without DEMO_CREDENTIALS answers { demoCredentials: false }
  await page.route("**/api/v1/config", (route) => route.fulfill({ json: { demoCredentials: false } }));
  await page.reload();
  await page.getByRole("button", { name: "ورود | ثبت‌نام" }).first().click();
  await expect(dialog).toBeVisible({ timeout: 20000 });
  await page.waitForTimeout(300); // let the config answer settle
  await expect(dialog.getByText("حساب نمونه برای تست:")).toHaveCount(0);
  await dialog.getByRole("tab", { name: "ثبت‌نام" }).click();
  await expect(dialog.getByRole("link", { name: "حریم خصوصی" })).toBeVisible();
  await expect(dialog.getByRole("link", { name: "شرایط استفاده" })).toBeVisible();
  await dialog.getByRole("link", { name: "حریم خصوصی" }).click();
  await expect(page).toHaveURL(/#\/privacy/);
  await expect(dialog).toBeHidden();
});

// P94.1 — the dialog used to hardcode white fields: on the dark mobile shell
// (below lg) that made typed text 1.13:1. It now uses design tokens, so both
// the typed text and the placeholder stay ≥ 4.5:1 against a dark field.
test.describe("phone-sized viewport (390×844)", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("at phone width the login dialog keeps typed text and placeholders readable", async ({ page }) => {
    await page.goto("/");
    // below md the header hides the login button; the drawer carries it
    await page.getByRole("button", { name: "باز کردن منو" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "ورود | ثبت‌نام" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible({ timeout: 20000 });
    await page.getByLabel("ایمیل").fill("founder@montamooz.ir");
    const stats = await dialog.evaluate((el) => {
      const input = el.querySelector<HTMLInputElement>("#login-email")!;
      const cs = getComputedStyle(input);
      return {
        typed: cs.color,
        placeholder: getComputedStyle(input, "::placeholder").color,
        fieldBg: cs.backgroundColor,
        dialogBg: getComputedStyle(el).backgroundColor,
      };
    });
    const lum = (cssColor: string): number => {
      const [r, g, b] = cssColor.match(/\d+/g)!.slice(0, 3).map(Number);
      const f = (c: number) => (c /= 255) <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const ratio = (a: string, b: string) => {
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    // the dark shell really applied (canvas #0B0B0B, card surface #151515)
    expect(stats.dialogBg).toBe("rgb(11, 11, 11)");
    expect(stats.fieldBg).toBe("rgb(21, 21, 21)");
    expect(ratio(stats.typed, stats.fieldBg)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(stats.placeholder, stats.fieldBg)).toBeGreaterThanOrEqual(4.5);
  });
});

test("logout clears the session", async ({ page }) => {
  await loginViaUI(page, DEMO_FOUNDER.email, DEMO_FOUNDER.password);
  await page.getByLabel("حساب کاربری").click();
  await page.getByRole("menuitem", { name: "خروج" }).click();
  await expect(page.getByRole("button", { name: "ورود | ثبت‌نام" }).first()).toBeVisible({
    timeout: 10000,
  });
  const cookies = await page.context().cookies();
  expect(cookies.find((c) => c.name === "ma_session")?.value ?? "").toBe("");
});
