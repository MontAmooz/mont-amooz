// P31.6 — OCR review UI e2e: list → review → edit/save → apply → new version.
//
// The OCR worker is not part of the e2e stack (no worker service runs here),
// so the job is created through the real API and its PROCESSED state is seeded
// straight into the run's throwaway SQLite DB. That is the same rule the OCR
// integration tests use: find the /tmp/oeg-test-*.db that holds this run's
// pamphlet, assert the path, never touch the dev DB. Everything after the seed
// (review, per-page decisions, PATCH, apply) is the real UI against the real
// draft API.
import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { DEMO_TEACHER_SARA, apiLogin, pageWithCookie } from "./utils";

const SAMPLE_PDF = path.join(__dirname, "fixtures", "sample.pdf");
const PASSWORD = "test-password-1234";

// bun:sqlite (the repo runs under bun; CI does not declare a sqlite3 CLI).
// The DB path and statement ride in the environment so no SQL is ever
// interpolated into the script source.
const READ_SCRIPT = `import { Database } from "bun:sqlite";
const db = new Database(process.env.OCR_E2E_DB, { readonly: true });
try {
  db.exec("PRAGMA busy_timeout = 5000");
  const row = db.query(process.env.OCR_E2E_SQL).get();
  console.log(row ? String(Object.values(row)[0]) : "");
} finally {
  db.close();
}`;
const WRITE_SCRIPT = `import { Database } from "bun:sqlite";
const db = new Database(process.env.OCR_E2E_DB);
try {
  db.exec("PRAGMA busy_timeout = 5000");
  db.exec(process.env.OCR_E2E_SQL);
} finally {
  db.close();
}`;

function bunSqlite(dbPath: string, sql: string, mode: "read" | "write"): string {
  return execFileSync("bun", ["-e", mode === "read" ? READ_SCRIPT : WRITE_SCRIPT], {
    env: { ...process.env, OCR_E2E_DB: dbPath, OCR_E2E_SQL: sql },
    encoding: "utf8",
  }).trim();
}

/** Newest throwaway DB that actually contains this run's pamphlet. */
function findRunDb(pamphletId: string): string {
  const dbs = fs
    .readdirSync("/tmp")
    .filter((f) => /^oeg-test-\d+\.db$/.test(f))
    .map((f) => {
      const dbPath = `/tmp/${f}`;
      try {
        return { path: dbPath, mtime: fs.statSync(dbPath).mtimeMs };
      } catch {
        return null; // the file can disappear between readdir and stat
      }
    })
    .filter((entry): entry is { path: string; mtime: number } => entry !== null)
    .sort((a, b) => b.mtime - a.mtime);
  for (const { path: db } of dbs) {
    try {
      if (bunSqlite(db, `SELECT count(*) FROM Pamphlet WHERE id='${pamphletId}'`, "read") === "1") {
        return db;
      }
    } catch {
      /* stale DB or another schema */
    }
  }
  throw new Error("OCR e2e could not find the run's throwaway SQLite DB");
}

function runSql(dbPath: string, statement: string): void {
  bunSqlite(dbPath, statement, "write");
}

function quote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/**
 * Turn the freshly-created (QUEUED, empty-draft) job into what the worker would
 * have committed: two DONE pages, an assembled draft, one low-confidence page
 * warning (so the apply dialog exercises the acknowledgement checkbox).
 */
function seedProcessedJob(opts: {
  dbPath: string;
  jobId: string;
  draftId: string;
}): { draftMarkdown: string } {
  const { dbPath, jobId, draftId } = opts;
  const now = Date.now();
  const suffix = `${now}-${Math.floor(Math.random() * 1000)}`;
  const page1Markdown = "## عنوان صفحهٔ اول\n\nمتن صفحهٔ اول با $x^2$.";
  const page2Markdown = "## عنوان صفحهٔ دوم\n\nمتن کم‌اعتماد صفحهٔ دوم.\n\n$$\\frac{a}{b}$$";
  const draftMarkdown = `${page1Markdown}\n\n${page2Markdown}`;

  const page1Blocks = [
    {
      id: "p1-b01",
      type: "heading",
      markdown: "## عنوان صفحهٔ اول",
      text: "عنوان صفحهٔ اول",
      confidence: 0.97,
      source: "ocr",
    },
    {
      id: "p1-b02",
      type: "paragraph",
      markdown: "متن صفحهٔ اول با $x^2$.",
      text: "متن صفحهٔ اول با x^2.",
      confidence: 0.92,
      source: "ocr",
    },
  ];
  const page2Blocks = [
    {
      id: "p2-b01",
      type: "paragraph",
      markdown: "متن کم‌اعتماد صفحهٔ دوم.",
      text: "متن کم‌اعتماد صفحهٔ دوم.",
      confidence: 0.35,
      source: "ocr",
    },
    {
      id: "p2-b02",
      type: "formula",
      markdown: "$$\\frac{a}{b}$$",
      latex: "\\frac{a}{b}",
      confidence: 0.4,
      source: "ocr",
      alternatives: [{ engineId: "fake", latex: "\\frac{a}{c}", confidence: 0.31 }],
    },
  ];
  const engineMeta = JSON.stringify({ id: "fake", version: "fake-1", passes: ["text"] });

  runSql(
    dbPath,
    [
      `UPDATE OcrJob SET status='SUCCEEDED', progress=100, pagesDone=2, pagesTotal=2,`,
      `engineId='fake', engineVersion='fake-1', startedAt=${now}, finishedAt=${now}, updatedAt=${now}`,
      `WHERE id=${quote(jobId)};`,
      `INSERT INTO OcrPage (id, jobId, pageNumber, status, width, height, dpi, text, markdown, blocks, confidence, warnings, engineMeta, createdAt, updatedAt) VALUES`,
      `(${quote(`e2e-p316-p1-${suffix}`)}, ${quote(jobId)}, 1, 'DONE', 1000, 1400, 150,`,
      `${quote("متن صفحهٔ اول")}, ${quote(page1Markdown)}, ${quote(JSON.stringify(page1Blocks))}, 0.92, '[]', ${quote(engineMeta)}, ${now}, ${now}),`,
      `(${quote(`e2e-p316-p2-${suffix}`)}, ${quote(jobId)}, 2, 'DONE', 1000, 1400, 150,`,
      `${quote("متن کم‌اعتماد صفحهٔ دوم")}, ${quote(page2Markdown)}, ${quote(JSON.stringify(page2Blocks))}, 0.38, '["LOW_CONFIDENCE_PAGE"]', ${quote(engineMeta)}, ${now}, ${now});`,
      `UPDATE OcrDraft SET markdown=${quote(draftMarkdown)}, warningCount=1, lowConfidenceCount=1, updatedAt=${now}`,
      `WHERE id=${quote(draftId)};`,
    ].join(" ")
  );

  return { draftMarkdown };
}

test("OCR review: list → review → edit/save → apply → new pamphlet version", async ({ page }) => {
  test.setTimeout(180000);
  // a non-admin author: admins are read-only in the review UI
  const cookie = await apiLogin(page.request, DEMO_TEACHER_SARA.email, DEMO_TEACHER_SARA.password);

  // ---- arrange: pamphlet + PDF attachment + OCR job through the real API ----
  const title = `جزوهٔ OCR E2E ${Date.now()}`;
  const created = await page.request.post("/api/v1/pamphlets", {
    data: {
      title,
      grade: "دهم",
      subject: "ریاضی",
      teachingMethod: "مفهومی",
      difficulty: "متوسط",
      // > 200 chars so the pamphlet view does not switch to the PDF-first tab.
      content:
        "# فصل اول\n\nاین جزوه برای آزمون انتها‌به‌انتهای بازبینی OCR ساخته شده است. " +
        "محتوای اولیه بلند است تا صفحهٔ جزوه روی تب محتوا بماند و آزمون بتواند تاریخچه را ببیند. ".repeat(2),
    },
  });
  expect(created.status()).toBe(201);
  const { id: pamphletId } = (await created.json()) as { id: string };

  const uploaded = await page.request.post(`/api/v1/pamphlets/${pamphletId}/attachments`, {
    multipart: {
      file: {
        name: "sample.pdf",
        mimeType: "application/pdf",
        buffer: fs.readFileSync(SAMPLE_PDF),
      },
    },
  });
  expect(uploaded.status()).toBe(201);
  const { id: attachmentId } = (await uploaded.json()) as { id: string };

  const jobRes = await page.request.post("/api/v1/ocr/jobs", { data: { attachmentId } });
  expect(jobRes.status()).toBe(201);
  const job = (await jobRes.json()) as { id: string; draftId: string };

  // The source route is session-authorized and streams the original inline.
  const source = await page.request.get(`/api/v1/ocr/jobs/${job.id}/source`);
  expect(source.status()).toBe(200);
  expect(source.headers()["content-type"]).toBe("application/pdf");

  // ---- seed the worker's terminal output into the throwaway DB ----
  const dbPath = findRunDb(pamphletId);
  expect(dbPath).toMatch(/^\/tmp\/oeg-test-\d+\.db$/);
  const { draftMarkdown } = seedProcessedJob({ dbPath, jobId: job.id, draftId: job.draftId });

  // Warm the nested pages route with real ids, one page at a time: the review
  // page's first page-detail fetch otherwise races Next dev's route-manifest
  // recompile (documented P17 race) and 404s an already-registered route.
  // Best effort: the review view also retries with backoff.
  for (const pageNumber of [1, 2]) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const warm = await page.request.get(`/api/v1/ocr/drafts/${job.draftId}/pages/${pageNumber}`);
      if (warm.status() === 200) break;
      await page.waitForTimeout(1000);
    }
  }

  // ---- act: the review UI ----
  const p = await pageWithCookie(page.context().browser()!, cookie);

  // list
  await p.goto("#/ocr");
  await expect(p.getByRole("heading", { name: /استخراج متن و فرمول/ })).toBeVisible({
    timeout: 20000,
  });
  await expect(p.getByText(title).first()).toBeVisible();
  await p.getByRole("link", { name: "بازبینی پیش‌نویس" }).first().click();

  // review
  await expect(p).toHaveURL(new RegExp(`#/ocr/${job.id}`), { timeout: 10000 });
  await expect(
    p.getByRole("heading", { name: "بازبینی استخراج متن و فرمول" })
  ).toBeVisible({ timeout: 20000 });
  await expect(p.getByText("هشدارهای پیش‌نویس").first()).toBeVisible();
  await expect(p.getByRole("link", { name: "باز کردن در تب جدید" })).toBeVisible();

  // per-page navigation + low-confidence page state
  await p.getByRole("button", { name: /صفحهٔ ۲/ }).first().click();
  const pagePane = p.getByRole("region", { name: "صفحهٔ ۲ برای بازبینی" });
  const pagesError = p.getByText("بارگذاری صفحه‌ها ناموفق بود");
  // Next dev can 404 an already-registered route while its manifest
  // recompiles; recover through the UI's own retry instead of flaking.
  await expect(pagePane.or(pagesError)).toBeVisible({ timeout: 30000 });
  if (await pagesError.isVisible()) {
    await p.getByRole("button", { name: "تلاش دوباره" }).click();
  }
  await expect(pagePane).toBeVisible({ timeout: 60000 });
  // Deterministic "detail loaded" state: the immutable block list and its
  // accept/reject controls only render from the pages API response (the
  // confidence/warning labels come from that same render).
  const blockActions = pagePane.getByRole("button", { name: /پذیرش بلوک/ });
  await expect(blockActions.first()).toBeVisible({ timeout: 30000 });
  await expect(pagePane.getByText("متن کم‌اعتماد صفحهٔ دوم.").first()).toBeVisible({
    timeout: 30000,
  });
  await expect(pagePane.getByText("کم‌اعتماد").first()).toBeVisible({ timeout: 30000 });
  await expect(pagePane.getByText("صفحهٔ کم‌اعتماد").first()).toBeVisible({ timeout: 30000 });

  // edit + explicit save (before block decisions, so the splice works on
  // the current text instead of a stale page snapshot)
  await p.getByRole("button", { name: "ویرایش" }).click();
  // two GeneratedPane copies exist (desktop split + mobile tabs); role locators
  // skip the hidden one, getByLabel would not.
  const editor = p.getByRole("textbox", { name: "متن پیش‌نویس" });
  await editor.fill(`${draftMarkdown}\n\nاین خط در بازبینی اضافه شد.`);
  await p.getByRole("button", { name: "ذخیره", exact: true }).click();
  await expect(
    p.getByRole("region", { name: "پیش‌نویس" }).getByText("ذخیره شد")
  ).toBeVisible({ timeout: 15000 });

  // reject the low-confidence paragraph: the markdown sent with the pageState
  // PATCH must lose the rejected block (it is what apply publishes), while the
  // kept formula stays.
  await pagePane.getByRole("button", { name: /رد بلوک/ }).first().click();
  await expect(editor).not.toHaveValue(/متن کم‌اعتماد صفحهٔ دوم/);
  // display math keeps both delimiter pairs (a string replacement would eat one)
  await expect(editor).toHaveValue(/\$\$\\frac\{a\}\{b\}\$\$/);

  // un-rejecting restores the block (the splice is reversible)…
  await pagePane.getByRole("button", { name: /رد بلوک/ }).first().click();
  await expect(editor).toHaveValue(/متن کم‌اعتماد صفحهٔ دوم/);
  // …and rejecting it again leaves the final state for the apply assertions.
  await pagePane.getByRole("button", { name: /رد بلوک/ }).first().click();
  await expect(editor).not.toHaveValue(/متن کم‌اعتماد صفحهٔ دوم/);
  await expect(
    p.getByRole("region", { name: "پیش‌نویس" }).getByText("ذخیره شد")
  ).toBeVisible({ timeout: 15000 });

  // apply dialog: explicit confirmation + warning acknowledgement
  await p.getByRole("button", { name: /اعمال پیش‌نویس/ }).click();
  const dialog = p.getByRole("dialog");
  await expect(dialog.getByText("اعمال پیش‌نویس به‌عنوان نسخهٔ جدید")).toBeVisible();
  const confirm = dialog.getByRole("button", { name: "تأیید و ثبت نسخهٔ جدید" });
  await expect(confirm).toBeDisabled(); // warnings exist → acknowledgement required
  await dialog.getByRole("checkbox", { name: "همهٔ هشدارها را بررسی کردم" }).click();
  await expect(confirm).toBeEnabled();
  await confirm.click();

  // ---- assert: the new version is visible on the pamphlet ----
  await expect(p).toHaveURL(new RegExp(`#/pamphlet/${pamphletId}`), { timeout: 20000 });
  await p.getByRole("tab", { name: /تاریخچه/ }).click();
  await expect(p.getByText("بازسازی از پیوست با OCR")).toBeVisible({ timeout: 15000 });

  // the published content is the markdown, not the raw page: the rejected block
  // must be gone and the manual edit kept.
  const detail = await p.request.get(`/api/v1/pamphlets/${pamphletId}`);
  expect(detail.status()).toBe(200);
  const applied = (await detail.json()) as { content: string };
  expect(applied.content).not.toContain("متن کم‌اعتماد صفحهٔ دوم");
  expect(applied.content).toContain("این خط در بازبینی اضافه شد.");
  expect(applied.content).toContain("$$\\frac{a}{b}$$");
  await p.context().close();
});

test("a new user sees the OCR empty state", async ({ page }) => {
  test.setTimeout(60000);
  const registered = await page.request.post("/api/v1/auth/register", {
    data: {
      email: `ocr-empty-${Date.now()}@montamooz.ir`,
      password: PASSWORD,
      fullName: "کاربر OCR",
      role: "معلم",
    },
  });
  expect(registered.status()).toBe(201);
  const cookie = (registered.headers()["set-cookie"] ?? "").split(";")[0];

  const p = await pageWithCookie(page.context().browser()!, cookie);
  await p.goto("#/ocr");
  await expect(p.getByText("هنوز تبدیلی ندارید")).toBeVisible({ timeout: 20000 });
  await p.context().close();
});

// 1×1 PNG — a real image for the multipart upload.
const PNG_BODY = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

test("pamphlet attachment → OCR entry → review → cancel", async ({ page }) => {
  test.setTimeout(120000);
  // Fresh author per test: the one-active-job rule would otherwise leak a
  // QUEUED job into a retry of this spec.
  const registered = await page.request.post("/api/v1/auth/register", {
    data: {
      email: `ocr-entry-${Date.now()}@montamooz.ir`,
      password: PASSWORD,
      fullName: "نویسندهٔ OCR",
      role: "معلم",
    },
  });
  expect(registered.status()).toBe(201);
  const cookie = (registered.headers()["set-cookie"] ?? "").split(";")[0];

  // Long content keeps the pamphlet view on the content tab (not PDF-first).
  const created = await page.request.post("/api/v1/pamphlets", {
    data: {
      title: `جزوهٔ ورود OCR ${Date.now()}`,
      grade: "دهم",
      subject: "ریاضی",
      teachingMethod: "مفهومی",
      difficulty: "متوسط",
      content: "# فصل اول\n\n" + "این محتوای اولیه برای آزمون ورود OCR از پیوست است. ".repeat(6),
    },
    headers: { Cookie: cookie },
  });
  expect(created.status()).toBe(201);
  const { id: pamphletId } = (await created.json()) as { id: string };

  const uploaded = await page.request.post(`/api/v1/pamphlets/${pamphletId}/attachments`, {
    multipart: {
      file: {
        name: "sample.pdf",
        mimeType: "application/pdf",
        buffer: fs.readFileSync(SAMPLE_PDF),
      },
    },
    headers: { Cookie: cookie },
  });
  expect(uploaded.status()).toBe(201);

  const p = await pageWithCookie(page.context().browser()!, cookie);
  await p.goto(`#/pamphlet/${pamphletId}`);
  await p.getByRole("tab", { name: /پیوست‌ها/ }).click();
  await p.getByRole("button", { name: "استخراج متن با OCR" }).click();

  // The review route opens on the freshly created (QUEUED) job.
  await expect(p).toHaveURL(/#\/ocr\//, { timeout: 20000 });
  await expect(
    p.getByRole("heading", { name: "بازبینی استخراج متن و فرمول" })
  ).toBeVisible({ timeout: 20000 });
  await expect(p.getByText("در صف").first()).toBeVisible();

  // Cancel UX from the review view (the API already supported it).
  await p.getByRole("button", { name: "لغو تبدیل" }).click();
  await expect(p.getByText("تبدیل لغو شد").first()).toBeVisible({ timeout: 15000 });
  await p.context().close();
});

test("create wizard: direct image upload → OCR job → review", async ({ page }) => {
  test.setTimeout(120000);
  const registered = await page.request.post("/api/v1/auth/register", {
    data: {
      email: `ocr-upload-${Date.now()}@montamooz.ir`,
      password: PASSWORD,
      fullName: "بارگذار OCR",
      role: "معلم",
    },
  });
  expect(registered.status()).toBe(201);
  const cookie = (registered.headers()["set-cookie"] ?? "").split(";")[0];
  const p = await pageWithCookie(page.context().browser()!, cookie);

  await p.goto("#/create");
  await expect(p.getByLabel("مراحل بارگذاری")).toBeVisible({ timeout: 20000 });
  await p.getByPlaceholder("مثلاً: جزوهٔ کامل ریاضی نهم — فصل معادله‌ها").fill(`جزوهٔ OCR ${Date.now()}`);
  await p.getByLabel("پایهٔ تحصیلی").click();
  await p.getByRole("option", { name: "دهم", exact: true }).click();
  await p.getByLabel("درس", { exact: true }).click();
  await p.getByRole("option", { name: "ریاضی", exact: true }).click();
  await p.getByLabel("روش تدریس").click();
  await p.getByRole("option", { name: "مفهومی", exact: true }).click();
  await p.getByLabel("سطح جزوه").click();
  await p.getByRole("option", { name: "متوسط", exact: true }).click();
  await p.getByRole("button", { name: "مرحلهٔ بعد" }).click();

  const editor = p.locator("textarea").first();
  await editor.waitFor({ timeout: 20000 });
  await editor.fill("# عنوان E2E\n\nاین متن برای آزمون E2E است و بیش از ده نویسه دارد.");
  await p.getByLabel("انتخاب تصویر صفحه برای OCR").setInputFiles({
    name: "page.png",
    mimeType: "image/png",
    buffer: PNG_BODY,
  });
  await expect(p.getByText("page.png")).toBeVisible();
  await p.getByRole("button", { name: "مرحلهٔ بعد" }).click();

  // Publishing uploads the image, creates the job and lands on its review.
  await p.getByRole("button", { name: "انتشار جزوه" }).click();
  await expect(p).toHaveURL(/#\/ocr\//, { timeout: 30000 });
  await expect(
    p.getByRole("heading", { name: "بازبینی استخراج متن و فرمول" })
  ).toBeVisible({ timeout: 20000 });
  await expect(p.getByText("در صف").first()).toBeVisible();
  await p.context().close();
});
