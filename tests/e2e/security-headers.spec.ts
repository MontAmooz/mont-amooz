// P98 (P51 re-verification) — the CSP is served on the document and holds in
// a real browser flow: the home page plus opening the auth dialog leaves no
// `securitypolicyviolation` event behind.
import { test, expect } from "@playwright/test";

test("CSP header is served and the home + auth dialog flow has no violation", async ({ page }) => {
  await page.addInitScript(() => {
    const violations: string[] = [];
    (window as unknown as { __cspViolations: string[] }).__cspViolations = violations;
    const onViolation = (event: Event) => {
      const e = event as SecurityPolicyViolationEvent;
      const entry = `${e.effectiveDirective} ${e.blockedURI}`;
      if (!violations.includes(entry)) violations.push(entry);
    };
    document.addEventListener("securitypolicyviolation", onViolation);
    window.addEventListener("securitypolicyviolation", onViolation);
  });

  const response = await page.goto("/");
  expect(response?.headers()["content-security-policy"]).toContain("default-src 'self'");
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();

  await page.getByRole("button", { name: "ورود | ثبت‌نام" }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("tab", { name: "ثبت‌نام" }).click();
  await expect(dialog.getByLabel("ایمیل")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  const violations = await page.evaluate(
    () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? []
  );
  expect(violations).toEqual([]);
});
