// Integration tests — P93.9: versioning, diff, fork and MR for non-Markdown
// formats (LaTeX/Typst/HTML), format-aware search and OCR draft apply.
import { describe, test, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import { PrismaClient } from "@prisma/client";
import { api, registerUser } from "../helpers/server";

const baseUrl = () => fs.readFileSync("/tmp/oeg-test-url.txt", "utf8").trim();

const token = (prefix: string) =>
  `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

function contentFor(format: "latex" | "typst" | "html", text: string, extra = ""): string {
  if (format === "latex") {
    return `\\documentclass{article}\n\\begin{document}\n${text}\n${extra}\n\\end{document}`;
  }
  if (format === "typst") {
    return `= عنوان جزوه\n\n${text}\n${extra}`;
  }
  return `<article><p>${text}</p>${extra ? `<p>${extra}</p>` : ""}</article>`;
}

async function createFormatPamphlet(
  cookie: string,
  format: "latex" | "typst" | "html",
  title: string,
  content: string
): Promise<string> {
  const res = await api<{ id: string; error?: string }>(baseUrl(), "/api/v1/pamphlets", {
    method: "POST",
    cookie,
    json: {
      title,
      grade: "دهم",
      subject: "ریاضی",
      teachingMethod: "مفهومی",
      difficulty: "متوسط",
      content,
      format,
    },
  });
  expect(res.status, JSON.stringify(res.data)).toBe(201);
  return res.data.id;
}

// ---------- versioning + diff ----------

describe("P93.9 — versioning and diff for non-Markdown formats", () => {
  test("a new version keeps the format and the diff works for latex, typst and html", async () => {
    const { cookie } = await registerUser(baseUrl());
    for (const format of ["latex", "typst", "html"] as const) {
      const oldToken = token("old");
      const newToken = token("new");
      const id = await createFormatPamphlet(
        cookie,
        format,
        `جزوهٔ ${format} برای دیف`,
        contentFor(format, `متن نخست ${oldToken} با طول کافی برای اعتبارسنجی.`)
      );

      const v2 = await api<{ versionNumber: number }>(
        baseUrl(),
        `/api/v1/pamphlets/${id}/versions`,
        {
          method: "POST",
          cookie,
          json: {
            content: contentFor(format, `متن دوم ${newToken} با طول کافی برای اعتبارسنجی.`),
            changeSummary: "ویرایش متن",
          },
        }
      );
      expect(v2.status).toBe(201);
      expect(v2.data.versionNumber).toBe(2);

      const diff = await api<{
        from: { versionNumber: number; format: string };
        to: { versionNumber: number; format: string };
        added: string[];
        removed: string[];
        addedCount: number;
        removedCount: number;
      }>(baseUrl(), `/api/v1/pamphlets/${id}/diff?from=1&to=2`, { cookie });
      expect(diff.status).toBe(200);
      expect(diff.data.from.format).toBe(format);
      expect(diff.data.to.format).toBe(format);
      expect(diff.data.addedCount).toBeGreaterThan(0);
      expect(diff.data.removedCount).toBeGreaterThan(0);
      expect(diff.data.added.join("\n")).toContain(newToken);
      expect(diff.data.removed.join("\n")).toContain(oldToken);
    }
  });

  test("diff between two different formats still returns both formats", async () => {
    const { cookie } = await registerUser(baseUrl());
    const id = await createFormatPamphlet(
      cookie,
      "latex",
      "جزوهٔ تغییر قالب برای دیف",
      contentFor("latex", "متن نسخهٔ نخست با طول کافی برای اعتبارسنجی قالب.")
    );
    const v2 = await api<{ versionNumber: number }>(
      baseUrl(),
      `/api/v1/pamphlets/${id}/versions`,
      {
        method: "POST",
        cookie,
        json: {
          content: contentFor("typst", "متن نسخهٔ دوم با طول کافی برای اعتبارسنجی قالب."),
          format: "typst",
        },
      }
    );
    expect(v2.status).toBe(201);

    const diff = await api<{
      from: { format: string };
      to: { format: string };
      addedCount: number;
    }>(baseUrl(), `/api/v1/pamphlets/${id}/diff?from=1&to=2`, { cookie });
    expect(diff.status).toBe(200);
    expect(diff.data.from.format).toBe("latex");
    expect(diff.data.to.format).toBe("typst");
    expect(diff.data.addedCount).toBeGreaterThan(0);
  });
});

// ---------- fork + MR ----------

describe("P93.9 — fork and MR for non-Markdown formats", () => {
  test("fork keeps the format and content for every non-Markdown format", async () => {
    for (const format of ["latex", "typst", "html"] as const) {
      const author = await registerUser(baseUrl());
      const forker = await registerUser(baseUrl());
      const text = `متن فورک‌شدنی ${token("fork")} با طول کافی برای اعتبارسنجی.`;
      const id = await createFormatPamphlet(
        author.cookie,
        format,
        `جزوهٔ ${format} برای فورک`,
        contentFor(format, text)
      );
      const fork = await api<{ id: string }>(
        baseUrl(),
        `/api/v1/pamphlets/${id}/fork`,
        { method: "POST", cookie: forker.cookie }
      );
      expect(fork.status).toBe(201);
      const detail = await api<{ format: string; content: string }>(
        baseUrl(),
        `/api/v1/pamphlets/${fork.data.id}`,
        { cookie: forker.cookie }
      );
      expect(detail.status).toBe(200);
      expect(detail.data.format).toBe(format);
      expect(detail.data.content).toContain(text);
    }
  });

  test("MR detail reports both formats and cross-format approval is rejected", async () => {
    const author = await registerUser(baseUrl());
    const forker = await registerUser(baseUrl());
    const targetId = await createFormatPamphlet(
      author.cookie,
      "latex",
      "جزوهٔ مقصد LaTeX",
      contentFor("latex", "متن مقصد با طول کافی برای اعتبارسنجی قالب.")
    );
    const fork = await api<{ id: string }>(
      baseUrl(),
      `/api/v1/pamphlets/${targetId}/fork`,
      { method: "POST", cookie: forker.cookie }
    );
    expect(fork.status).toBe(201);

    const changed = await api<{ versionNumber: number }>(
      baseUrl(),
      `/api/v1/pamphlets/${fork.data.id}/versions`,
      {
        method: "POST",
        cookie: forker.cookie,
        json: {
          content: contentFor("typst", "متن پیشنهادی Typst با طول کافی برای اعتبارسنجی."),
          format: "typst",
        },
      }
    );
    expect(changed.status).toBe(201);

    const mr = await api<{ id: string }>(baseUrl(), "/api/v1/merge-requests", {
      method: "POST",
      cookie: forker.cookie,
      json: { sourceId: fork.data.id, targetId, title: "پیشنهاد ادغام بین‌قالبی" },
    });
    expect(mr.status).toBe(201);

    const detail = await api<{ sourceFormat: string; targetFormat: string; diff: unknown }>(
      baseUrl(),
      `/api/v1/merge-requests/${mr.data.id}`,
      { cookie: author.cookie }
    );
    expect(detail.status).toBe(200);
    expect(detail.data.sourceFormat).toBe("typst");
    expect(detail.data.targetFormat).toBe("latex");
    expect(detail.data.diff).toBeTruthy();

    const review = await api<{ error: string }>(
      baseUrl(),
      `/api/v1/merge-requests/${mr.data.id}/review`,
      { method: "POST", cookie: author.cookie, json: { action: "approve" } }
    );
    expect(review.status).toBe(400);
    expect(review.data.error).toBe(
      "تغییر قالب در درخواست ادغام پشتیبانی نمی‌شود؛ نسخهٔ جدید را با همان قالب ثبت کنید یا مستقیم ویرایش کنید"
    );
  });
});

// ---------- search (plain-text extraction) ----------

describe("P93.9 — search uses plain text for non-Markdown formats", () => {
  test("finds a pamphlet by body text in latex, typst and html", async () => {
    const { cookie } = await registerUser(baseUrl());
    for (const format of ["latex", "typst", "html"] as const) {
      const word = token("BodyWord");
      const id = await createFormatPamphlet(
        cookie,
        format,
        `جزوهٔ جستجوی ${format}`,
        contentFor(format, `واژهٔ یکتای ${word} در متن جزوه.`)
      );
      const search = await api<{ items: Array<{ id: string }>; total: number }>(
        baseUrl(),
        `/api/v1/pamphlets?query=${encodeURIComponent(word)}&pageSize=48`
      );
      expect(search.status).toBe(200);
      expect(search.data.items.some((item) => item.id === id)).toBe(true);
    }
  });

  test("does not match command names or markup attributes", async () => {
    const { cookie } = await registerUser(baseUrl());
    const latexPkg = token("pkg");
    const typstFont = token("font");
    const htmlAttr = token("attr");
    const latexId = await createFormatPamphlet(
      cookie,
      "latex",
      "جزوهٔ فرمان LaTeX",
      `\\documentclass{article}\n\\usepackage{${latexPkg}}\n\\begin{document}\nمتن بدنهٔ جزوه برای جستجو با طول کافی است.\n\\end{document}`
    );
    const typstId = await createFormatPamphlet(
      cookie,
      "typst",
      "جزوهٔ فرمان Typst",
      `#set text(font: "${typstFont}")\n= عنوان\n\nمتن بدنهٔ جزوه برای جستجو با طول کافی است.`
    );
    const htmlId = await createFormatPamphlet(
      cookie,
      "html",
      "جزوهٔ صفت HTML",
      `<article title="${htmlAttr}"><p>متن بدنهٔ جزوه برای جستجو با طول کافی است.</p></article>`
    );

    for (const [word, id] of [
      [latexPkg, latexId],
      [typstFont, typstId],
      [htmlAttr, htmlId],
    ] as const) {
      const search = await api<{ items: Array<{ id: string }> }>(
        baseUrl(),
        `/api/v1/pamphlets?query=${encodeURIComponent(word)}&pageSize=48`
      );
      expect(search.status).toBe(200);
      expect(search.data.items.some((item) => item.id === id)).toBe(false);
    }
  });
});

// ---------- OCR draft apply on a non-Markdown base ----------

function throwawayDbPath(): string {
  const dbs = fs
    .readdirSync("/tmp")
    .filter((f) => /^oeg-test-\d+\.db$/.test(f))
    .map((f) => ({ path: `/tmp/${f}`, mtime: fs.statSync(`/tmp/${f}`).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
  if (dbs.length === 0) throw new Error("no /tmp/oeg-test-*.db found — global setup did not run");
  return dbs[0].path;
}

let db: PrismaClient | null = null;
const createdUserIds: string[] = [];
const createdPamphletIds: string[] = [];

beforeAll(() => {
  if (process.env.TEST_DATABASE_URL) return;
  db = new PrismaClient({ datasourceUrl: `file:${throwawayDbPath()}` });
});

afterAll(async () => {
  if (!db) return;
  await db.ocrJob.deleteMany({ where: { requestedById: { in: createdUserIds } } });
  await db.pamphlet.deleteMany({ where: { id: { in: createdPamphletIds } } });
  await db.user.deleteMany({ where: { id: { in: createdUserIds } } });
  await db.rateLimitAttempt.deleteMany({
    where: { key: { in: createdUserIds.map((id) => `ocr-apply:${id}`) } },
  });
  await db.$disconnect();
});

const ocrSuite = process.env.TEST_DATABASE_URL ? describe.skip : describe;

ocrSuite("P93.9 — OCR draft apply on a LaTeX pamphlet", () => {
  test("applies the Markdown draft as a new Markdown version while keeping the LaTeX base", async () => {
    const author = await registerUser(baseUrl());
    createdUserIds.push(author.user.id);
    const baseContent = contentFor(
      "latex",
      "متن نسخهٔ پایهٔ LaTeX برای اعمال پیش‌نویس OCR با طول کافی."
    );
    const pamphletId = await createFormatPamphlet(
      author.cookie,
      "latex",
      "جزوهٔ LaTeX برای OCR",
      baseContent
    );
    createdPamphletIds.push(pamphletId);

    const draftMarkdown = `# بازنویسی OCR\n\n${token("ocr")} این متن از پیش‌نویس OCR آمده و بیش از سی نویسه دارد.`;
    const job = await db!.ocrJob.create({
      data: {
        pamphletId,
        requestedById: author.user.id,
        status: "SUCCEEDED",
        finishedAt: new Date(),
      },
      select: { id: true },
    });
    const draft = await db!.ocrDraft.create({
      data: {
        jobId: job.id,
        pamphletId,
        baseVersionNumber: 1,
        status: "DRAFT",
        revision: 0,
        markdown: draftMarkdown,
        partial: false,
        warningCount: 0,
      },
      select: { id: true },
    });

    const applied = await api<{ versionId: string; versionNumber: number }>(
      baseUrl(),
      `/api/v1/ocr/drafts/${draft.id}/apply`,
      {
        method: "POST",
        cookie: author.cookie,
        json: { expectedRevision: 0, confirm: true, changeSummary: "اعمال OCR" },
      }
    );
    expect(applied.status).toBe(201);
    expect(applied.data.versionNumber).toBe(2);

    const rows = await db!.pamphletVersion.findMany({
      where: { pamphletId },
      orderBy: { versionNumber: "asc" },
      select: { versionNumber: true, format: true, content: true },
    });
    const byNumber = new Map(rows.map((v) => [v.versionNumber, v]));
    expect(byNumber.get(1)?.format).toBe("latex");
    expect(byNumber.get(1)?.content).toBe(baseContent);
    expect(byNumber.get(2)?.format).toBe("markdown");
    expect(byNumber.get(2)?.content).toBe(draftMarkdown);

    const detail = await api<{ format: string; content: string }>(
      baseUrl(),
      `/api/v1/pamphlets/${pamphletId}`,
      { cookie: author.cookie }
    );
    expect(detail.status).toBe(200);
    expect(detail.data.format).toBe("markdown");
    expect(detail.data.content).toBe(draftMarkdown);
  });
});
