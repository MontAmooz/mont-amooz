// P100 — approved error surfaces: full pages inside the real shell, status-aware
// ErrorBox copy, offline banner and inline auth validation.
import { test, expect } from "@playwright/test";
import { DEMO_STUDENT, loginViaUI } from "./utils";

test("unknown URL renders the 404 screen with the request path", async ({ page }) => {
  const path = `/missing-page-${Date.now()}`;
  await page.goto(path);
  const screen = page.locator('[data-error-screen="404"]');
  await expect(screen).toBeVisible({ timeout: 20000 });
  await expect(screen.getByRole("heading", { name: "این صفحه در کتابخانه نیست" })).toBeVisible();
  await expect(screen.locator(".err-meta-value")).toHaveText(path);
});

test("unknown hash route renders the SPA 404 screen", async ({ page }) => {
  await page.goto("/#/no-such-route/abc");
  const screen = page.locator('[data-error-screen="404"]');
  await expect(screen).toBeVisible({ timeout: 20000 });
  await expect(screen.getByRole("heading", { name: "این صفحه در کتابخانه نیست" })).toBeVisible();
  await expect(screen.locator(".err-meta-value")).toHaveText("#/no-such-route/abc");
});

test("chrome navigation from a server 404 returns to the app root", async ({ page }) => {
  await page.goto(`/missing-nav-${Date.now()}`);
  await expect(page.locator('[data-error-screen="404"]')).toBeVisible({ timeout: 20000 });
  await page.getByRole("banner").getByRole("link", { name: "مُنت‌آموز — صفحهٔ اصلی" }).click();
  await page.waitForFunction(() => window.location.pathname === "/");
  await expect(page.locator('[data-error-screen]')).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "کتابخانهٔ زندهٔ جزوه‌های درسی ایران" })).toBeVisible({
    timeout: 20000,
  });
});

test("login on a server 401 page returns to the app root", async ({ page }) => {
  test.setTimeout(90000);
  await page.goto("/lab2/demo/401");
  await expect(page.locator('[data-error-screen="401"]')).toBeVisible({ timeout: 20000 });
  await page.getByRole("button", { name: "ورود / ثبت‌نام" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible({ timeout: 10000 });
  await dialog.getByLabel("ایمیل").fill(DEMO_STUDENT.email);
  await dialog.getByLabel("رمز عبور").fill(DEMO_STUDENT.password);
  await dialog.getByRole("button", { name: "ورود به حساب" }).click();
  await page.waitForFunction(() => window.location.pathname === "/");
  await expect(page.locator('[data-error-screen]')).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "کتابخانهٔ زندهٔ جزوه‌های درسی ایران" })).toBeVisible({
    timeout: 20000,
  });
});

test("anonymous session, exam-result and edit routes show the 401 screen", async ({ page }) => {
  for (const hash of ["#/session/anything", "#/exam/x/result/y", "#/edit/x"]) {
    await page.goto(`/${hash}`);
    await expect(page.locator('[data-error-screen="401"]')).toBeVisible({ timeout: 20000 });
  }
});

test("anonymous protected route shows 401 and resumes after login", async ({ page }) => {
  test.setTimeout(90000);
  await page.goto("/#/wallet");
  const screen = page.locator('[data-error-screen="401"]');
  await expect(screen).toBeVisible({ timeout: 20000 });
  await expect(screen.getByRole("heading", { name: "برای دیدن این صفحه وارد شو" })).toBeVisible();

  await screen.getByRole("button", { name: "ورود / ثبت‌نام" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible({ timeout: 10000 });
  await dialog.getByLabel("ایمیل").fill(DEMO_STUDENT.email);
  await dialog.getByLabel("رمز عبور").fill(DEMO_STUDENT.password);
  await dialog.getByRole("button", { name: "ورود به حساب" }).click();

  await expect(page).toHaveURL(/#\/wallet/, { timeout: 20000 });
  await expect(page.getByRole("heading", { name: "کیف پول" })).toBeVisible({ timeout: 20000 });
});

test("a signed-in non-admin gets the 403 screen on #/admin", async ({ page }) => {
  test.setTimeout(90000);
  await loginViaUI(page, DEMO_STUDENT.email, DEMO_STUDENT.password);
  await page.goto("/#/admin");
  const screen = page.locator('[data-error-screen="403"]');
  await expect(screen).toBeVisible({ timeout: 20000 });
  await expect(screen.getByRole("heading", { name: "اجازهٔ دیدن این صفحه را نداری" })).toBeVisible();
  await expect(screen.getByText("پنل مدیریت فقط برای مدیر سایت است", { exact: false })).toBeVisible();
});

test("API 429 and 503 responses show their own ErrorBox copy and retry", async ({ page }) => {
  const pattern = /\/api\/v1\/pamphlets(\?|$)/;
  await page.route(pattern, (route) =>
    route.fulfill({
      status: 429,
      contentType: "application/json",
      body: JSON.stringify({ error: "محدودیت آزمایشی" }),
    })
  );
  await page.goto("/");
  const box429 = page.locator('[data-error-status="429"]');
  await expect(box429).toBeVisible({ timeout: 20000 });
  await expect(box429).toContainText("یک‌کم آرام‌تر");

  await page.unroute(pattern);
  await page.route(pattern, (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ error: "سرویس آزمایشی" }),
    })
  );
  await box429.getByRole("button", { name: "تلاش دوباره" }).click();
  const box503 = page.locator('[data-error-status="503"]');
  await expect(box503).toBeVisible({ timeout: 20000 });
  await expect(box503).toContainText("الان در دسترس نیستیم");
});

test("network failure and offline state show distinct copy and the offline banner", async ({ page }) => {
  const pattern = /\/api\/v1\/pamphlets(\?|$)/;
  await page.route(pattern, (route) => route.abort());
  await page.goto("/");

  const network = page.locator('[data-error-status="0"]');
  await expect(network).toBeVisible({ timeout: 20000 });
  await expect(network).toContainText("ارتباط با سرور برقرار نشد");
  await expect(page.locator("[data-offline-banner]")).toHaveCount(0);

  await page.evaluate(() => {
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
    window.dispatchEvent(new Event("offline"));
  });
  await expect(page.locator("[data-offline-banner]")).toBeVisible();

  await network.getByRole("button", { name: "تلاش دوباره" }).click();
  const offline = page.locator('[data-error-status="offline"]');
  await expect(offline).toBeVisible({ timeout: 20000 });
  await expect(offline).toContainText("اتصال به اینترنت قطع است");
});

test("a mid-session 401 reopens login with the expiry hint", async ({ page }) => {
  test.setTimeout(90000);
  await loginViaUI(page, DEMO_STUDENT.email, DEMO_STUDENT.password);
  await page.evaluate(() => {
    window.location.hash = "#/";
  });
  const search = page.locator('form[role="search"] input[type="search"]').last();
  await search.waitFor({ state: "visible", timeout: 10000 });
  await page.route(/\/api\/v1\/pamphlets(\?|$)/, (route) =>
    route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ error: "نشست منقضی شد" }),
    })
  );
  await search.fill("ریاضی");
  await search.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible({ timeout: 20000 });
  await expect(dialog.getByText("نشستت منقضی شد؛ برای ادامه دوباره وارد شو.")).toBeVisible();
});

test("login form validates fields inline with aria attributes", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "ورود | ثبت‌نام" }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible({ timeout: 20000 });

  await dialog.getByRole("button", { name: "ورود به حساب" }).click();
  const emailError = dialog.locator("#login-email-error");
  await expect(emailError).toHaveText("نشانی ایمیل را وارد کنید.");
  await expect(dialog.locator("#login-password-error")).toHaveText("رمز عبور را وارد کنید.");

  const email = dialog.locator("#login-email");
  await expect(email).toHaveAttribute("aria-invalid", "true");
  await expect(email).toHaveAttribute("aria-describedby", "login-email-error");

  await email.fill("not-an-email");
  await dialog.locator("#login-password").fill("secret");
  await dialog.getByRole("button", { name: "ورود به حساب" }).click();
  await expect(emailError).toContainText("قالب ایمیل درست نیست");
  await expect(dialog.getByRole("alert")).toHaveCount(1);
});
