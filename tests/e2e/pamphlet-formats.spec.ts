// P93.11 — every pamphlet format has an E2E path: the reader renders it
// (Markdown text, HTML sandboxed iframe, LaTeX/Typst PDF preview or accessible
// tool-missing error), download buttons are reachable by role, and export
// failures are announced with role="alert".
import { test, expect, type Page } from "@playwright/test";
import { DEMO_STUDENT, loginViaUI } from "./utils";

const stamp = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

async function createPamphlet(
  page: Page,
  format: "markdown" | "html" | "latex" | "typst",
  marker: string
): Promise<string> {
  const body = `متن نشانه ${marker} برای آزمون قالب و بیش از سی نویسه طول دارد.`;
  const content =
    format === "markdown"
      ? `## عنوان\n\n${body}`
      : format === "html"
        ? `<article><p>${body}</p></article>`
        : format === "latex"
          ? `\\documentclass{article}\n\\begin{document}\n${body}\n\\end{document}`
          : `= عنوان\n\n${body}`;
  const res = await page.request.post("/api/v1/pamphlets", {
    data: {
      title: `جزوهٔ ${format} ${marker}`,
      grade: "دهم",
      subject: "ریاضی",
      teachingMethod: "مفهومی",
      difficulty: "متوسط",
      content,
      format,
    },
  });
  expect(res.status()).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

test.beforeEach(async ({ page }) => {
  await loginViaUI(page, DEMO_STUDENT.email, DEMO_STUDENT.password);
});

test("Markdown pamphlet renders text and both download buttons are enabled", async ({ page }) => {
  const marker = `md${stamp()}`;
  const id = await createPamphlet(page, "markdown", marker);
  await page.goto(`/#/pamphlet/${id}`);
  const reader = page.locator(".oeg-markdown");
  await expect(reader).toBeVisible({ timeout: 20000 });
  await expect(reader.getByText(marker)).toBeVisible();

  const pdfButton = page.getByRole("button", { name: "دانلود PDF" });
  await expect(pdfButton).toBeVisible();
  await expect(pdfButton).toBeEnabled();
  const htmlButton = page.getByRole("button", { name: "دانلود HTML" });
  await expect(htmlButton).toBeVisible();
  await expect(htmlButton).toBeEnabled();
});

test("HTML pamphlet renders in a sandboxed iframe and both downloads are enabled", async ({ page }) => {
  const marker = `html${stamp()}`;
  const id = await createPamphlet(page, "html", marker);
  await page.goto(`/#/pamphlet/${id}`);

  const frame = page.locator('iframe[title="محتوای جزوه"]');
  await expect(frame).toBeVisible({ timeout: 20000 });
  await expect(frame).toHaveAttribute("sandbox", "");
  await expect(frame.contentFrame().getByText(marker)).toBeVisible({ timeout: 20000 });

  await expect(page.getByRole("button", { name: "دانلود PDF" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "دانلود HTML" })).toBeEnabled();
});

test("LaTeX and Typst show a PDF preview or an accessible error; HTML download is disabled with a reason", async ({ page }) => {
  test.setTimeout(180000);
  for (const format of ["latex", "typst"] as const) {
    const marker = `${format}${stamp()}`;
    const id = await createPamphlet(page, format, marker);
    await page.goto(`/#/pamphlet/${id}`);

    // Tool installed → PDF preview iframe; tool missing → role="alert" error.
    const previewOrError = page.locator(
      'iframe[title="پیش‌نمایش PDF جزوه"], [role="alert"][data-format]'
    );
    await expect(previewOrError.first()).toBeVisible({ timeout: 60000 });

    const pdfButton = page.getByRole("button", { name: "دانلود PDF" });
    await expect(pdfButton).toBeVisible();
    await expect(pdfButton).toBeEnabled();

    const htmlButton = page.getByRole("button", { name: /دانلود HTML/ });
    await expect(htmlButton).toBeVisible();
    await expect(htmlButton).toBeDisabled();
    const title = await htmlButton.getAttribute("title");
    expect(title).toContain("خروجی HTML");
    expect(title).toContain("فعال نیست");
    await expect(htmlButton).toHaveAttribute("aria-label", /خروجی HTML/);
  }
});

test("export failure is announced with role=alert and leaves the button usable", async ({ page }) => {
  const marker = `err${stamp()}`;
  const id = await createPamphlet(page, "markdown", marker);
  await page.route("**/api/v1/pamphlets/*/export*", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ error: "موتور ساخت فایل این قالب روی سرور فعال نیست" }),
    })
  );
  await page.goto(`/#/pamphlet/${id}`);
  await expect(page.locator(".oeg-markdown")).toBeVisible({ timeout: 20000 });

  const pdfButton = page.getByRole("button", { name: "دانلود PDF" });
  await pdfButton.click();

  const alert = page.getByRole("alert").filter({ hasText: "دانلود خروجی ناموفق بود" });
  await expect(alert.first()).toBeVisible({ timeout: 15000 });
  await expect(
    page.getByText("موتور ساخت فایل این قالب روی سرور فعال نیست").first()
  ).toBeVisible();
  await expect(pdfButton).toBeEnabled();
});
