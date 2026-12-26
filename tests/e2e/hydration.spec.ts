// P92.1 — no React hydration mismatch on first load of the shell routes.
// The shell is a client SPA rendered on the server; any attribute mismatch in the
// first render shows up as a React console error right after hydration.
import { test, expect, type ConsoleMessage } from "@playwright/test";

const HYDRATION_ERROR = /hydrated but some attributes|didn't match the client|hydration failed/i;

function collectHydrationErrors(page: import("@playwright/test").Page) {
  const errors: string[] = [];
  page.on("console", (m: ConsoleMessage) => {
    if (m.type() === "error" && HYDRATION_ERROR.test(m.text())) errors.push(m.text());
  });
  return errors;
}

for (const hash of ["/#/", "/#/courses"]) {
  test(`no hydration error on ${hash}`, async ({ page }) => {
    const hydrationErrors = collectHydrationErrors(page);
    // /auth/me is fired by the mount effect, i.e. only after hydration has run.
    const sessionCheck = page.waitForResponse((r) => r.url().includes("/api/v1/auth/me"), {
      timeout: 30000,
    });
    await page.goto(hash);
    const sessionRes = await sessionCheck;
    // ADR-0024 (P92.3): an anonymous visit gets 200 { user: null }, no 401 noise.
    expect(sessionRes.status()).toBe(200);
    expect(await sessionRes.json()).toEqual({ user: null });
    // Give React a moment to report a mismatch if there were one.
    await page.waitForTimeout(500);
    expect(hydrationErrors).toEqual([]);
  });
}
