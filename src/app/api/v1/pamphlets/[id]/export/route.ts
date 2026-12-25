// GET /api/v1/pamphlets/[id]/export?target=pdf|html — on-demand export of the
// visible version's content (ADR-0023 §3/§7, P93.5). Same read rule as the
// pamphlet detail: hidden/paid/session material answers 404 to outsiders;
// drafts are only exported for the author/admin.
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/server/auth";
import { canReadPamphlet } from "@/lib/server/access";
import { fail } from "@/lib/server/http";
import { checkRateLimit, getClientIp, RateLimitError } from "@/lib/server/rate-limit";
import {
  EngineCompileError,
  EngineUnavailableError,
  engineCapabilities,
  exportFile,
  exportSupportsTarget,
  validateContent,
  type ExportTarget,
} from "@/lib/server/pamphlet-engine";
import { isPamphletFormat } from "@/lib/constants";
import { toFaDigits } from "@/lib/format";

const RATE_LIMIT = 10; // exports per minute per user (or IP for guests)
const RATE_WINDOW_SEC = 60;

function asciiFileName(target: ExportTarget, versionNumber: number): string {
  return `pamphlet-v${versionNumber}.${target}`;
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const url = new URL(req.url);
  const targetInput = url.searchParams.get("target") ?? url.searchParams.get("format") ?? "pdf";
  if (targetInput !== "pdf" && targetInput !== "html") {
    return fail("نوع خروجی انتخاب‌شده معتبر نیست");
  }
  const target: ExportTarget = targetInput;

  const user = await getCurrentUser();
  const read = await canReadPamphlet(user?.id ?? null, id);
  if (!read.canRead) return fail("جزوه پیدا نشد", 404);

  const p = await db.pamphlet.findUnique({
    where: { id },
    select: {
      title: true,
      authorId: true,
      author: { select: { fullName: true } },
      versions: {
        select: {
          id: true,
          versionNumber: true,
          content: true,
          format: true,
          approvedAt: true,
        },
        orderBy: { versionNumber: "desc" },
      },
    },
  });
  if (!p) return fail("جزوه پیدا نشد", 404);

  const canSeeDrafts = !!user && (user.id === p.authorId || user.isAdmin);
  const visible = canSeeDrafts ? p.versions : p.versions.filter((v) => v.approvedAt !== null);
  const latest = visible[0];
  if (!latest) return fail("جزوه پیدا نشد", 404);

  const format = isPamphletFormat(latest.format) ? latest.format : "markdown";
  if (!exportSupportsTarget(format, target)) {
    return fail("خروجی HTML برای این قالب فعال نیست؛ خروجی PDF را انتخاب کنید");
  }
  if (!engineCapabilities()[format].export) {
    return fail("موتور ساخت فایل این قالب روی سرور فعال نیست", 503);
  }
  const contentError = validateContent(format, latest.content);
  if (contentError) return fail(contentError);

  const rateKey = `pamphlet-export:${user?.id ?? getClientIp(req)}`;
  try {
    await checkRateLimit(rateKey, RATE_LIMIT, RATE_WINDOW_SEC);
  } catch (e) {
    if (e instanceof RateLimitError) return fail(e.message, 429);
    return fail("ساخت فایل خروجی ناموفق بود", 500);
  }

  let file;
  try {
    file = await exportFile(format, latest.content, target, {
      title: p.title,
      subtitle: `${p.author.fullName} · نسخهٔ ${toFaDigits(latest.versionNumber)}`,
    });
  } catch (e) {
    if (e instanceof EngineUnavailableError) return fail(e.message, 503);
    if (e instanceof EngineCompileError) return fail(e.message, 400);
    console.error("pamphlet export failed:", e);
    return fail("ساخت فایل خروجی ناموفق بود", 500);
  }
  if (!file) return fail("موتور ساخت فایل این قالب روی سرور فعال نیست", 503);

  return new Response(new Uint8Array(file.buffer), {
    status: 200,
    headers: {
      "Content-Type": file.contentType,
      "Content-Disposition": `attachment; filename="${asciiFileName(target, latest.versionNumber)}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Length": String(file.buffer.length),
    },
  });
}
