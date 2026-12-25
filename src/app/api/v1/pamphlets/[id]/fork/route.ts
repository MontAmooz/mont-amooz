// POST /api/v1/pamphlets/[id]/fork — fork a pamphlet (not your own)
import { db } from "@/lib/db";
import { countContentLines } from "@/lib/diff";
import { isPamphletFormat } from "@/lib/constants";
import { fail, ok, requireUser, unauthorized } from "@/lib/server/http";
import { formatDisabledError } from "@/lib/server/pamphlet-engine";
import { latestContent } from "@/lib/server/serializers";
import { approvedVersionWhere } from "@/lib/server/versions";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  if (!user) return unauthorized();

  const source = await db.pamphlet.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      authorId: true,
      forkedFromId: true,
      grade: true,
      stage: true,
      subject: true,
      chapter: true,
      teachingMethod: true,
      difficulty: true,
      versions: {
        // PL-07: fork the content the public can actually read.
        where: approvedVersionWhere,
        select: { content: true, format: true },
        orderBy: { versionNumber: "desc" },
        take: 1,
      },
    },
  });
  if (!source) return fail("جزوه پیدا نشد", 404);
  if (source.authorId === user.id) {
    return fail("نمی‌توانید جزوهٔ خودتان را فورک کنید", 403);
  }

  const sourceVersion = source.versions[0];
  const content = latestContent(source.versions);
  // ADR-0023 §8: a fork keeps the source version's format.
  const format = isPamphletFormat(sourceVersion?.format) ? sourceVersion.format : "markdown";
  // P93.12: forking creates a new pamphlet in the source format, so the
  // rollout flag applies here too.
  const disabled = formatDisabledError(format);
  if (disabled) return fail(disabled);

  // Fork of a fork keeps the lineage title; fresh forks get the «(فورک)» suffix.
  const forkishSuffix =
    source.title.endsWith("(فورک)") || source.title.endsWith("(نسخهٔ بهبودیافته)");
  const title = source.forkedFromId || forkishSuffix ? source.title : `${source.title} (فورک)`;

  const fork = await db.pamphlet.create({
    data: {
      title,
      description: `فورکی از «${source.title}»`,
      grade: source.grade,
      stage: source.stage,
      subject: source.subject,
      chapter: source.chapter,
      teachingMethod: source.teachingMethod,
      difficulty: source.difficulty,
      authorId: user.id,
      forkedFromId: source.id,
      versions: {
        create: {
          versionNumber: 1,
          content,
          format,
          changeSummary: "فورک از جزوهٔ اصلی",
          createdById: user.id,
        },
      },
      contributions: {
        create: { userId: user.id, score: Math.max(countContentLines(content), 10) },
      },
    },
    select: { id: true },
  });
  return ok({ id: fork.id }, 201);
}
