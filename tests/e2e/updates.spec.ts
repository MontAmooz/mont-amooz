// P65 (PL-13) — a new version of a bookmarked pamphlet appears under updates
// (real notification from the approval event) and opens the pamphlet.
import { test, expect, request as pwRequest } from "@playwright/test";
import { DEMO_STUDENT, DEMO_TEACHER_SARA, loginViaUI, pageWithCookie } from "./utils";

test("a new version of a bookmarked pamphlet appears under updates", async ({ page, browser }) => {
  await loginViaUI(page, DEMO_STUDENT.email, DEMO_STUDENT.password);
  const origin = new URL(page.url()).origin;
  const title = `جزوهٔ اعلان ${Date.now()}`;

  const created = await page.request.post("/api/v1/pamphlets", {
    data: {
      title,
      grade: "دهم",
      subject: "ریاضی",
      teachingMethod: "مفهومی",
      difficulty: "متوسط",
      content: `## بخش اول\n\n${"متن اولیه. ".repeat(20)}`,
    },
  });
  expect(created.status()).toBe(201);
  const { id } = (await created.json()) as { id: string };

  // A second user bookmarks it through its own API context, so the page
  // session of the author is never replaced.
  const teacherApi = await pwRequest.newContext({ baseURL: origin });
  const login = await teacherApi.post("/api/v1/auth/login", {
    data: { email: DEMO_TEACHER_SARA.email, password: "123456" },
  });
  expect(login.status()).toBe(200);
  const cookie = login.headers()["set-cookie"].split(";")[0];
  expect((await teacherApi.post("/api/v1/bookmarks", { data: { pamphletId: id } })).status()).toBe(201);

  // The author publishes a new version → the approval event notifies bookmarkers.
  const publish = await page.request.post(`/api/v1/pamphlets/${id}/versions`, {
    data: { content: `## بخش دوم\n\n${"متن تازه. ".repeat(20)}`, changeSummary: "نسخهٔ دوم" },
  });
  expect(publish.status()).toBe(201);

  const teacherPage = await pageWithCookie(browser, cookie);
  await teacherPage.goto("/#/updates");
  const row = teacherPage
    .getByRole("list", { name: "اعلان‌های نسخهٔ جدید" })
    .getByRole("listitem")
    .filter({ hasText: title });
  await expect(row).toBeVisible({ timeout: 20000 });
  await row.getByRole("button").click();
  await expect(teacherPage).toHaveURL(new RegExp(`#/pamphlet/${id}`));

  await teacherApi.dispose();
});
