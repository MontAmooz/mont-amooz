// P69 (PL-14) — the app is installable: manifest linked and served, icons
// reachable, and the minimal service worker registers.
import { test, expect } from "@playwright/test";

test("manifest, icons and service worker are served", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");

  const manifest = await page.evaluate(async () => {
    const res = await fetch("/manifest.webmanifest");
    return res.json() as Promise<{ name: string; display: string; icons: Array<{ src: string }> }>;
  });
  expect(manifest.name).toBeTruthy();
  expect(manifest.display).toBe("standalone");
  expect(manifest.icons.length).toBeGreaterThanOrEqual(2);
  for (const icon of manifest.icons) {
    expect((await page.request.get(icon.src)).status(), icon.src).toBe(200);
  }

  await expect
    .poll(
      () => page.evaluate(() => navigator.serviceWorker.ready.then((registration) => !!registration.active)),
      { timeout: 15000 }
    )
    .toBe(true);
});
