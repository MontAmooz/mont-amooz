// /api/v1/pamphlets — GET (list/search/sort/paginate) + POST (create)
import { db } from "@/lib/db";
import { DIFFICULTIES, GRADES, PAMPHLET_CONTENT_MIN_LENGTH, resolveStageForGrade, SUBJECTS, TEACHING_METHODS, isPamphletFormat, isStage } from "@/lib/constants";
import { countContentLines } from "@/lib/diff";
import { normalizePersian } from "@/lib/format";
import type { PamphletListResponse, PamphletSummary } from "@/lib/types";
import {
  asString,
  fail,
  ok,
  oneOf,
  readJson,
  requireUser,
  unauthorized,
} from "@/lib/server/http";
import { latestContent, pamphletSummaryInclude, toPamphletSummary } from "@/lib/server/serializers";
import { extractPlainText, formatDisabledError, resolveFormatInput, sanitizeHtmlContent, validateContent } from "@/lib/server/pamphlet-engine";
import { approvedVersionWhere, approvalFor } from "@/lib/server/versions";

// ---------- GET: list ----------
export async function GET(req: Request) {
  const url = new URL(req.url);
  const query = (url.searchParams.get("query") ?? "").trim();
  const grade = url.searchParams.get("grade") ?? "";
  const stage = url.searchParams.get("stage") ?? "";
  const subject = url.searchParams.get("subject") ?? "";
  const method = url.searchParams.get("method") ?? url.searchParams.get("teachingMethod") ?? "";
  const difficulty = url.searchParams.get("difficulty") ?? "";
  const sort = url.searchParams.get("sort") ?? "newest";
  const page = Math.max(1, parseInt(url.searchParams.get("page") ?? "1", 10) || 1);
  const pageSize = Math.min(
    48,
    Math.max(1, parseInt(url.searchParams.get("pageSize") ?? "12", 10) || 12)
  );

  // Dataset is small: fetch candidates with relations and filter in JS
  // (Persian-normalized search over title/description/subject/chapter/latest content
  // can't be expressed natively in Prisma/SQLite).
  const rows = await db.pamphlet.findMany({
    where: { hiddenAt: null }, // P20 — admin-hidden pamphlets leave the public list
    include: { ...pamphletSummaryInclude, versions: { where: approvedVersionWhere, select: { versionNumber: true, content: true, format: true }, orderBy: { versionNumber: "desc" } } },
  });

  const nq = normalizePersian(query);
  const awaitingCommunity = url.searchParams.get("awaitingCommunity") === "1";
  const filtered = rows.filter((p) => {
    if (grade && p.grade !== grade) return false;
    if (stage && p.stage !== stage) return false;
    // ADR-0026 — value "unknown" matches «نمی‌دانم» (null) fields;
    // "awaitingCommunity=1" matches pamphlets with any null taxonomy field.
    if (subject && (subject === "unknown" ? p.subject !== null : p.subject !== subject)) return false;
    if (method && (method === "unknown" ? p.teachingMethod !== null : p.teachingMethod !== method)) return false;
    if (difficulty && (difficulty === "unknown" ? p.difficulty !== null : p.difficulty !== difficulty)) return false;
    if (awaitingCommunity && (p.subject !== null && p.teachingMethod !== null && p.difficulty !== null)) return false;
    if (nq) {
      // ADR-0023 §8: search matches the plain text of the latest approved
      // version, so markup in LaTeX/Typst/HTML does not hide words or match
      // command names.
      const latest = p.versions[0];
      const latestFormat = latest && isPamphletFormat(latest.format) ? latest.format : "markdown";
      const latestText = latest ? extractPlainText(latestFormat, latest.content) : "";
      const fields = [p.title, p.description ?? "", p.subject ?? "", p.chapter ?? "", latestText];
      // ADR-0012 — attachment extractedText is searchable too
      const attachmentText = p.attachments
        .map((a) => a.extractedText ?? "")
        .join(" ");
      if (attachmentText) fields.push(attachmentText);
      const matched = fields.some((f) => normalizePersian(f).includes(nq));
      if (!matched) return false;
    }
    return true;
  });

  let items: PamphletSummary[] = filtered.map(toPamphletSummary);

  if (sort === "popular") {
    items.sort((a, b) => b.viewCount - a.viewCount);
  } else if (sort === "top") {
    items.sort((a, b) => b.ratingAvg - a.ratingAvg || b.ratingCount - a.ratingCount);
  } else if (sort === "forks_desc") {
    items.sort((a, b) => b.forkCount - a.forkCount || b.viewCount - a.viewCount);
  } else {
    items.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  }

  const total = items.length;
  const start = (page - 1) * pageSize;
  const response: PamphletListResponse = {
    items: items.slice(start, start + pageSize),
    total,
    page,
    pageSize,
  };
  return ok(response);
}

// ---------- POST: create ----------
export async function POST(req: Request) {
  const user = await requireUser();
  if (!user) return unauthorized();

  const body = await readJson(req);
  if (!body) return fail("داده‌های ارسالی نامعتبر است");

  const title = asString(body.title)?.trim() ?? "";
  if (title.length < 3 || title.length > 120) {
    return fail("عنوان باید بین ۳ تا ۱۲۰ نویسه باشد");
  }
  const description = asString(body.description)?.trim() ?? "";
  if (description.length > 500) return fail("توضیحات حداکثر ۵۰۰ نویسه است");
  const grade = oneOf(body.grade, GRADES);
  if (!grade) return fail("پایه تحصیلی انتخاب‌شده معتبر نیست");
  const stage = resolveStageForGrade(grade, body.stage);
  if (!isStage(stage)) return fail(stage);
  // ADR-0026 — the three taxonomy fields may be «نمی‌دانم» (empty → null); the
  // community fills them later through feedback. Grade stays mandatory.
  const subject = oneOf(body.subject, SUBJECTS) ?? null;
  if (body.subject && !subject) return fail("درس انتخاب‌شده معتبر نیست");
  const chapter = asString(body.chapter)?.trim() ?? "";
  if (chapter.length > 120) return fail("نام فصل حداکثر ۱۲۰ نویسه است");
  const teachingMethod = oneOf(body.teachingMethod, TEACHING_METHODS) ?? null;
  if (body.teachingMethod && !teachingMethod) return fail("روش تدریس انتخاب‌شده معتبر نیست");
  const difficulty = oneOf(body.difficulty, DIFFICULTIES) ?? null;
  if (body.difficulty && !difficulty) return fail("سطح دشواری انتخاب‌شده معتبر نیست");
  let content = asString(body.content) ?? "";
  // ADR-0023 — format per version, default markdown for existing clients.
  const formatResult = resolveFormatInput(body.format);
  if ("error" in formatResult) return fail(formatResult.error);
  const format = formatResult.format;
  // P93.12: the rollout flag can keep tool-dependent formats off.
  const disabled = formatDisabledError(format);
  if (disabled) return fail(disabled);
  // HTML content is sanitized before it is stored (ADR-0023 §4).
  if (format === "html") content = sanitizeHtmlContent(content);
  if (content.trim().length < PAMPHLET_CONTENT_MIN_LENGTH) {
    return fail("محتوای جزوه باید حداقل ۳۰ نویسه باشد");
  }
  const contentError = validateContent(format, content);
  if (contentError) return fail(contentError);

  const pamphlet = await db.pamphlet.create({
    data: {
      title,
      description: description || null,
      grade,
      stage,
      subject,
      chapter: chapter || null,
      teachingMethod,
      difficulty,
      authorId: user.id,
      versions: {
        create: {
          versionNumber: 1,
          content,
          format,
          changeSummary: "انتشار نسخهٔ اول",
          createdById: user.id,
          // ADR-0018: the author self-publishes, so v1 is approved.
          ...approvalFor(user.id),
        },
      },
      contributions: {
        create: { userId: user.id, score: Math.max(countContentLines(content), 10) },
      },
    },
    select: { id: true },
  });
  return ok({ id: pamphlet.id }, 201);
}
