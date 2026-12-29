// موج ۱ بازطراحی (P104.2 / ADR-0028) — دو دروازهٔ مشارکت:
// پیشنهاد اصلاح (ثبت ← پذیرش نویسنده ← نسخهٔ تازه)، رأی جامعه، و ساخت نسخهٔ خودم
// (بدون پسوند «(فورک)» در عنوان، با نشان «برگرفته از»).
import { test, expect, type Page, type Browser, type APIRequestContext } from "@playwright/test";
import { DEMO_STUDENT, DEMO_TEACHER_SARA, DEMO_FOUNDER, apiLogin, pageWithCookie } from "./utils";

type Account = { email: string; password: string };

/** A fresh cookie-free request context — the anchor must come from the PUBLIC
 * (approved) content, not a draft only the author can see. */
async function publicRequest(
  browser: Browser
): Promise<{ req: APIRequestContext; close: () => Promise<void> }> {
  const ctx = await browser.newContext();
  return { req: ctx.request, close: () => ctx.close() };
}

async function loginCookie(request: APIRequestContext, account: Account): Promise<string> {
  return apiLogin(request, account.email, account.password);
}

interface OwnedPamphlet {
  id: string;
  content: string;
  title: string;
}

/** A fresh pamphlet authored by the demo author — the create route approves v1
 * (the author approves their own content), so it is public immediately. */
async function createAuthorPamphlet(
  request: APIRequestContext,
  cookie: string
): Promise<OwnedPamphlet> {
  const title = `فیزیک: حرکت‌شناسی برای آزمون E2E ${Date.now()}`;
  const content = `# حرکت‌شناسی (E2E)\n\nدر این جزوه با شتاب ثابت آشنا می‌شویم و سه معادلهٔ اصلی حرکت را می‌آموزیم.\n\nمسئلهٔ ماشین با شتاب ۲ متر بر مجذور ثانیه، نمونهٔ اصلی این جزوه است.`;
  const res = await request.post("/api/v1/pamphlets", {
    headers: { cookie, "content-type": "application/json" },
    data: {
      title,
      description: "جزوهٔ ساخته‌شده برای آزمون دو دروازهٔ مشارکت",
      grade: "دهم",
      stage: "متوسطه",
      subject: "فیزیک",
      teachingMethod: "مفهومی",
      difficulty: "متوسط",
      content,
    },
  });
  expect(res.status()).toBe(201);
  const { id } = (await res.json()) as { id: string };
  return { id, content, title };
}

function pickAnchor(content: string): string {
  // an exact contiguous substring of the raw content — no character stripping
  const line = content
    .split("\n")
    .map((l) => l.trim())
    .find(
      (l) =>
        l.length >= 12 && !/^[#>!*\-_[`~|]/.test(l) && !l.startsWith("[") && !l.startsWith("<")
    );
  const base = line ?? content.trim().split("\n")[0];
  return base.slice(0, 12);
}

test("guest → both participation doors lead to the login dialog", async ({ page }) => {
  const list = await page.request.get("/api/v1/pamphlets?pageSize=8");
  const { items } = (await list.json()) as { items: Array<{ id: string }> };
  await page.goto(`#/pamphlet/${items[0].id}`);

  await page.getByRole("button", { name: "پیشنهاد اصلاح" }).click({ timeout: 20000 });
  const authDialog = page.getByRole("dialog");
  await expect(authDialog).toBeVisible({ timeout: 10000 });
  await expect(authDialog.getByRole("tab", { name: "ورود" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "ساخت نسخهٔ خودم" }).click({ timeout: 20000 });
  await expect(page.getByRole("dialog")).toBeVisible({ timeout: 10000 });
});

test("reader suggests → author accepts → the content carries the replacement", async ({ page }) => {
  const authorCookie = await loginCookie(page.request, DEMO_STUDENT);
  const { id: pamphletId, content } = await createAuthorPamphlet(page.request, authorCookie);
  const anchor = pickAnchor(content);
  const suggested = "متن اصلاح‌شدهٔ آزمایشی E2E";

  // the suggester (Sara) is not the author
  const saraCookie = await loginCookie(page.request, DEMO_TEACHER_SARA);
  const sp = await pageWithCookie(page.context().browser()!, saraCookie);
  await sp.goto(`#/pamphlet/${pamphletId}`);
  await sp.getByRole("button", { name: "پیشنهاد اصلاح" }).click({ timeout: 20000 });
  await sp.locator("#sug-selected").fill(anchor);
  await sp.locator("#sug-suggested").fill(suggested);
  const send = sp.waitForResponse(
    (r) => r.url().includes("/edit-suggestions") && r.request().method() === "POST",
    { timeout: 20000 }
  );
  await sp.getByRole("button", { name: "فرستادن پیشنهاد" }).click();
  const res = await send;
  expect(res.status()).toBe(201);
  await expect(sp.getByText("پیشنهاد تو ثبت شد").first()).toBeVisible({ timeout: 10000 });
  await sp.context().close();

  // the author sees the suggestion and accepts it
  const ap = await pageWithCookie(page.context().browser()!, authorCookie);
  await ap.goto(`#/pamphlet/${pamphletId}`);
  await ap.getByRole("tab", { name: /پیشنهادهای اصلاح/ }).click({ timeout: 20000 });
  await expect(ap.getByText(anchor).first()).toBeVisible({ timeout: 20000 });
  await ap.getByRole("button", { name: "پذیرفتن" }).first().click();
  await ap
    .getByRole("alertdialog")
    .getByRole("button", { name: "پذیرفتن" })
    .click({ timeout: 10000 });
  await expect(ap.getByText(/پذیرفته شد/).first()).toBeVisible({ timeout: 10000 });

  // the new approved version carries the replacement, not the anchor
  const { req: pub, close: closePub } = await publicRequest(page.context().browser()!);
  const after = await pub.get(`/api/v1/pamphlets/${pamphletId}`);
  const detail = (await after.json()) as { content: string; latestVersionNumber: number };
  expect(detail.content).toContain(suggested);
  expect(detail.content).not.toContain(anchor);
  expect(detail.latestVersionNumber).toBeGreaterThanOrEqual(2);
  await closePub();
  await ap.context().close();
});

test("community votes on an open suggestion (one changeable vote per user)", async ({ page }) => {
  const authorCookie = await loginCookie(page.request, DEMO_STUDENT);
  const { id: pamphletId, content } = await createAuthorPamphlet(page.request, authorCookie);
  const anchor = pickAnchor(content);

  const saraCookie = await loginCookie(page.request, DEMO_TEACHER_SARA);
  const sug = await page.request.post(`/api/v1/pamphlets/${pamphletId}/edit-suggestions`, {
    headers: { cookie: saraCookie, "content-type": "application/json" },
    data: { selectedText: anchor, suggestedText: "جانشین رأی‌گیری E2E" },
  });
  expect(sug.status()).toBe(201);
  const { suggestion } = (await sug.json()) as { suggestion: { id: string } };

  // the founder is neither author nor suggester
  const founderCookie = await loginCookie(page.request, DEMO_FOUNDER);
  const vote = await page.request.post(
    `/api/v1/pamphlets/${pamphletId}/edit-suggestions/${suggestion.id}/vote`,
    { headers: { cookie: founderCookie, "content-type": "application/json" }, data: { value: "ENDORSE" } }
  );
  expect(vote.status()).toBe(200);
  expect(((await vote.json()) as { endorseCount: number }).endorseCount).toBe(1);

  // the UI shows the count on the author's page
  const ap = await pageWithCookie(page.context().browser()!, authorCookie);
  await ap.goto(`#/pamphlet/${pamphletId}`);
  await ap.getByRole("tab", { name: /پیشنهادهای اصلاح/ }).click({ timeout: 20000 });
  await expect(ap.getByText("جانشین رأی‌گیری E2E")).toBeVisible({ timeout: 20000 });
  await ap.context().close();
});

test("«ساخت نسخهٔ خودم» keeps the title clean and shows the «برگرفته از» badge", async ({ page }) => {
  const authorCookie = await loginCookie(page.request, DEMO_STUDENT);
  const { id: sourceId, title: sourceTitle } = await createAuthorPamphlet(page.request, authorCookie);

  const saraCookie = await loginCookie(page.request, DEMO_TEACHER_SARA);
  const sp = await pageWithCookie(page.context().browser()!, saraCookie);
  await sp.goto(`#/pamphlet/${sourceId}`);

  await sp.getByRole("button", { name: "ساخت نسخهٔ خودم" }).click({ timeout: 20000 });
  await sp.waitForURL(/#\/edit\//, { timeout: 20000 });
  const forkId = sp.url().match(/#\/edit\/([a-z0-9]+)/)?.[1];
  expect(forkId).toBeTruthy();
  await expect(sp.getByLabel("خلاصهٔ تغییرات این نسخه")).toBeVisible({ timeout: 20000 });

  // API: the copy keeps the source title (no «(فورک)» suffix) and the lineage
  const { req: pub, close: closePub } = await publicRequest(page.context().browser()!);
  const forkRes = await pub.get(`/api/v1/pamphlets/${forkId}`, {
    headers: { cookie: saraCookie },
  });
  const fork = (await forkRes.json()) as {
    title: string;
    description?: string | null;
    forkedFromId?: string | null;
  };
  expect(fork.forkedFromId).toBe(sourceId);
  expect(fork.title?.replace(/\s+/g, " ")).toBe(sourceTitle.replace(/\s+/g, " "));
  expect(fork.description ?? "").toContain("برگرفته از");

  // UI: the lineage banner on the copy's page
  await sp.goto(`#/pamphlet/${forkId}`);
  await expect(sp.getByText(/این جزوه برگرفته از/)).toBeVisible({ timeout: 20000 });
  await closePub();
  await sp.context().close();
});
