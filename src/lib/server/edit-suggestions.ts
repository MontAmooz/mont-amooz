// مُنت‌آموز — «پیشنهاد اصلاح» (موج ۱ بازطراحی سرویس جزوه — ADR-0028).
//
// دروازهٔ ۱ مشارکت: خواننده متنِ نشان‌شدهٔ یک جزوه را با جانشین پیشنهادی
// می‌فرستد — بدون فورک و بدون MergeRequest. پذیرش نویسنده = merge انسانی و
// ساخت نسخهٔ تازهٔ append-only (ADR-0018: تأییدکننده = نویسندهٔ محتوا).
// ۱۴ روز سکوت نویسنده با پیمایش تنبل و رأی جامعه خودش اعمال می‌شود
// (برچسب «خودکار» روی نسخه)؛ پیشنهاد بی‌پشتوانه منقضی می‌شود، نه اعمال.
//
// اعمال پیشنهاد با CAS: ابتدا claim ردیف در تراکنش تعاملی (قفل نویسندهٔ
// SQLite → هیچ نسخهٔ دیگری بین بازخوانی مبنا و create نمی‌آید — الگوی
// P31.5)، بعد بازخوانیِ نسخهٔ تأییدشدهٔ فعلی و جای‌گذاری متن.
import { db } from "@/lib/db";
import { lineDiff } from "@/lib/diff";
import {
  EDIT_SUGGESTION_AUTO_MIN_ENDORSE,
  EDIT_SUGGESTION_AUTO_RATIO,
  EDIT_SUGGESTION_CREATE_RATE,
  EDIT_SUGGESTION_DEADLINE_DAYS,
  EDIT_SUGGESTION_MAX_NOTE,
  EDIT_SUGGESTION_MAX_SELECTED,
  EDIT_SUGGESTION_MAX_SUGGESTED,
  EDIT_SUGGESTION_VOTE_RATE,
} from "@/lib/constants";
import { withBusyRetry } from "@/lib/ocr/worker/retry";
import { canReadPamphlet } from "@/lib/server/access";
import { notify } from "@/lib/server/notify";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { approvalFor, approvedVersionWhere } from "@/lib/server/versions";
import { notifyBookmarkersOfApprovedVersion } from "@/lib/server/version-notify";

export type EditSuggestionStatus = "OPEN" | "ACCEPTED" | "REJECTED" | "EXPIRED";
export type EditSuggestionVoteValue = "ENDORSE" | "OPPOSE";

/** API-shaped error: the route maps message+status straight to the response. */
export class EditSuggestionError extends Error {
  constructor(
    message: string,
    public status: number
  ) {
    super(message);
    this.name = "EditSuggestionError";
  }
}

// ---------- pure helpers (unit-tested) ----------

/** Replace the first occurrence of `selectedText` (then its trimmed form) in
 * `content` with `suggestedText`; null when the anchor is gone — the caller
 * answers 409 instead of guessing. Whitespace/ZWNJ-normalized matching is
 * deliberately out of wave-1 scope. */
export function applyTextSuggestion(
  content: string,
  selectedText: string,
  suggestedText: string
): string | null {
  const idx = content.indexOf(selectedText);
  if (idx !== -1) {
    return content.slice(0, idx) + suggestedText + content.slice(idx + selectedText.length);
  }
  const trimmed = selectedText.trim();
  if (trimmed.length > 0) {
    const t = content.indexOf(trimmed);
    if (t !== -1) {
      return content.slice(0, t) + suggestedText + content.slice(t + trimmed.length);
    }
  }
  return null;
}

/** Expiry decision for an overdue OPEN suggestion: auto-apply only with real
 * community support (≥ min endorse and ≥ ratio share), otherwise plain expire —
 * a silent or opposed suggestion must never write content. */
export function suggestionExpiryOutcome(
  endorseCount: number,
  opposeCount: number
): "APPLY" | "EXPIRE" {
  const total = endorseCount + opposeCount;
  if (endorseCount < EDIT_SUGGESTION_AUTO_MIN_ENDORSE || total === 0) return "EXPIRE";
  return endorseCount / total >= EDIT_SUGGESTION_AUTO_RATIO ? "APPLY" : "EXPIRE";
}

// ---------- counters ----------

async function refreshVoteCounters(suggestionId: string): Promise<void> {
  const rows = await db.pamphletEditSuggestionVote.groupBy({
    by: ["value"],
    where: { suggestionId },
    _count: { _all: true },
  });
  const endorse = rows.find((r) => r.value === "ENDORSE")?._count._all ?? 0;
  const oppose = rows.find((r) => r.value === "OPPOSE")?._count._all ?? 0;
  await db.pamphletEditSuggestion.update({
    where: { id: suggestionId },
    data: { endorseCount: endorse, opposeCount: oppose },
  });
}

// ---------- create ----------

export interface CreateEditSuggestionInput {
  pamphletId: string;
  userId: string;
  selectedText: string;
  suggestedText: string;
  note?: string;
}

export async function createEditSuggestion(input: CreateEditSuggestionInput) {
  const selected = input.selectedText.trim();
  const suggested = input.suggestedText.trim();
  const note = input.note?.trim() || null;

  if (selected.length < 3) {
    throw new EditSuggestionError("متن نشان‌شده را انتخاب کن (حداقل ۳ نویسه)", 400);
  }
  if (selected.length > EDIT_SUGGESTION_MAX_SELECTED) {
    throw new EditSuggestionError("متن نشان‌شده بیش از حد مجاز است", 400);
  }
  if (suggested.length < 1) {
    throw new EditSuggestionError("جانشین پیشنهادی را بنویس", 400);
  }
  if (suggested.length > EDIT_SUGGESTION_MAX_SUGGESTED) {
    throw new EditSuggestionError("جانشین پیشنهادی بیش از حد مجاز است", 400);
  }
  if (note && note.length > EDIT_SUGGESTION_MAX_NOTE) {
    throw new EditSuggestionError("توضیح بیش از حد مجاز است", 400);
  }

  await checkRateLimit(
    `edit-suggestion:${input.userId}`,
    EDIT_SUGGESTION_CREATE_RATE.limit,
    EDIT_SUGGESTION_CREATE_RATE.windowSec
  );

  const read = await canReadPamphlet(input.userId, input.pamphletId);
  if (!read.canRead) throw new EditSuggestionError("جزوه پیدا نشد", 404);

  const pamphlet = await db.pamphlet.findUnique({
    where: { id: input.pamphletId },
    select: { authorId: true, title: true },
  });
  if (!pamphlet) throw new EditSuggestionError("جزوه پیدا نشد", 404);
  if (pamphlet.authorId === input.userId) {
    throw new EditSuggestionError(
      "نویسندهٔ جزوه می‌تواند مستقیم ویرایش کند؛ پیشنهاد اصلاح برای خواننده‌هاست",
      400
    );
  }

  const base = await db.pamphletVersion.findFirst({
    where: { pamphletId: input.pamphletId, ...approvedVersionWhere },
    orderBy: { versionNumber: "desc" },
  });
  if (!base) {
    throw new EditSuggestionError("این جزوه هنوز نسخهٔ تأییدشده ندارد", 400);
  }
  if (applyTextSuggestion(base.content, selected, suggested) === null) {
    throw new EditSuggestionError("متن نشان‌شده در نسخهٔ فعلی جزوه پیدا نشد", 400);
  }

  const suggestion = await db.pamphletEditSuggestion.create({
    data: {
      pamphletId: input.pamphletId,
      baseVersionId: base.id,
      baseVersionNumber: base.versionNumber,
      createdById: input.userId,
      selectedText: selected,
      suggestedText: suggested,
      note,
      deadlineAt: new Date(Date.now() + EDIT_SUGGESTION_DEADLINE_DAYS * 24 * 3600 * 1000),
    },
  });

  // best-effort: a failed notification never breaks the suggestion
  await notify({
    userId: pamphlet.authorId,
    actorId: input.userId,
    type: "EDIT_SUGGESTION_RECEIVED",
    title: "یک پیشنهاد اصلاح برای جزوه‌ات دارد",
    body: `«${suggestion.selectedText.slice(0, 60)}…» — ببین و پذیرفته یا ردش کن؛ بعد از ۱۴ روز خودش تصمیم می‌گیرد.`,
    linkUrl: `#/pamphlet/${input.pamphletId}`,
    relatedId: suggestion.id,
    relatedType: "pamphlet",
  });

  return suggestion;
}

// ---------- vote ----------

export interface VoteEditSuggestionInput {
  suggestionId: string;
  userId: string;
  value: EditSuggestionVoteValue;
}

export async function voteEditSuggestion(input: VoteEditSuggestionInput) {
  await checkRateLimit(
    `edit-suggestion-vote:${input.userId}`,
    EDIT_SUGGESTION_VOTE_RATE.limit,
    EDIT_SUGGESTION_VOTE_RATE.windowSec
  );

  const suggestion = await db.pamphletEditSuggestion.findUnique({
    where: { id: input.suggestionId },
    select: {
      id: true,
      pamphletId: true,
      status: true,
      createdById: true,
      pamphlet: { select: { authorId: true } },
    },
  });
  if (!suggestion) throw new EditSuggestionError("پیشنهاد اصلاح پیدا نشد", 404);
  if (suggestion.status !== "OPEN") {
    throw new EditSuggestionError("این پیشنهاد دیگر باز نیست", 400);
  }
  const read = await canReadPamphlet(input.userId, suggestion.pamphletId);
  if (!read.canRead) throw new EditSuggestionError("جزوه پیدا نشد", 404);
  if (suggestion.pamphlet.authorId === input.userId) {
    throw new EditSuggestionError("نویسندهٔ جزوه رأی نمی‌دهد؛ تصمیم با خودش است", 400);
  }
  if (suggestion.createdById === input.userId) {
    throw new EditSuggestionError("نمی‌توانی به پیشنهاد خودت رأی بدهی", 400);
  }

  await db.pamphletEditSuggestionVote.upsert({
    where: {
      suggestionId_userId: { suggestionId: input.suggestionId, userId: input.userId },
    },
    create: { suggestionId: input.suggestionId, userId: input.userId, value: input.value },
    update: { value: input.value },
  });
  await refreshVoteCounters(input.suggestionId);

  const fresh = await db.pamphletEditSuggestion.findUnique({
    where: { id: input.suggestionId },
    select: { endorseCount: true, opposeCount: true },
  });
  return { endorseCount: fresh?.endorseCount ?? 0, opposeCount: fresh?.opposeCount ?? 0 };
}

// ---------- decide (author) ----------

export interface DecideEditSuggestionInput {
  suggestionId: string;
  userId: string; // the pamphlet author
  action: "accept" | "reject";
}

export interface DecideEditSuggestionResult {
  status: "ACCEPTED" | "REJECTED";
  appliedVersionNumber?: number;
}

export async function decideEditSuggestion(
  input: DecideEditSuggestionInput
): Promise<DecideEditSuggestionResult> {
  const suggestion = await db.pamphletEditSuggestion.findUnique({
    where: { id: input.suggestionId },
    select: {
      id: true,
      pamphletId: true,
      status: true,
      createdById: true,
      selectedText: true,
      suggestedText: true,
      pamphlet: { select: { authorId: true, title: true } },
      createdBy: { select: { fullName: true } },
    },
  });
  if (!suggestion) throw new EditSuggestionError("پیشنهاد اصلاح پیدا نشد", 404);
  if (suggestion.pamphlet.authorId !== input.userId) {
    throw new EditSuggestionError("فقط نویسندهٔ جزوه می‌تواند پیشنهاد اصلاح را تصمیم بگیرد", 403);
  }
  if (suggestion.status !== "OPEN") {
    throw new EditSuggestionError("این پیشنهاد قبلاً بررسی شده است", 400);
  }

  // ----- reject -----
  if (input.action === "reject") {
    const updated = await db.pamphletEditSuggestion.updateMany({
      where: { id: suggestion.id, status: "OPEN" },
      data: { status: "REJECTED", decidedById: input.userId, decidedAt: new Date() },
    });
    if (updated.count === 0) {
      throw new EditSuggestionError("این پیشنهاد قبلاً بررسی شده است", 400);
    }
    await notify({
      userId: suggestion.createdById,
      actorId: input.userId,
      type: "EDIT_SUGGESTION_DECIDED",
      title: "پیشنهاد اصلاح تو رد شد",
      body: `«${suggestion.pamphlet.title}» — نویسنده پیشنهادت را رد کرد.`,
      linkUrl: `#/pamphlet/${suggestion.pamphletId}`,
      relatedId: suggestion.id,
      relatedType: "pamphlet",
    });
    return { status: "REJECTED" };
  }

  // ----- accept: one interactive transaction, CAS claim first (P31.5 pattern)
  const decided = await withBusyRetry(() =>
    db.$transaction(async (tx) => {
      const claim = await tx.pamphletEditSuggestion.updateMany({
        where: { id: suggestion.id, status: "OPEN" },
        data: { status: "ACCEPTED", decidedById: input.userId, decidedAt: new Date() },
      });
      if (claim.count === 0) {
        throw new EditSuggestionError("این پیشنهاد قبلاً بررسی شده است", 400);
      }

      // authoritative re-read INSIDE the transaction: the anchor must exist in
      // the current approved content, or the accept fails honestly (409)
      const base = await tx.pamphletVersion.findFirst({
        where: { pamphletId: suggestion.pamphletId, ...approvedVersionWhere },
        orderBy: { versionNumber: "desc" },
      });
      if (!base) throw new EditSuggestionError("این جزوه هنوز نسخهٔ تأییدشده ندارد", 400);
      const nextContent = applyTextSuggestion(
        base.content,
        suggestion.selectedText,
        suggestion.suggestedText
      );
      if (nextContent === null) {
        throw new EditSuggestionError(
          "متن نشان‌شده در نسخهٔ فعلی جزوه پیدا نشد؛ نسخه از زمان ثبت پیشنهاد عوض شده است",
          409
        );
      }

      const maxVersion = await tx.pamphletVersion.aggregate({
        where: { pamphletId: suggestion.pamphletId },
        _max: { versionNumber: true },
      });
      const nextNumber = (maxVersion._max.versionNumber ?? 0) + 1;

      const version = await tx.pamphletVersion.create({
        data: {
          pamphletId: suggestion.pamphletId,
          versionNumber: nextNumber,
          content: nextContent,
          format: base.format,
          changeSummary: `پیشنهاد اصلاح از «${suggestion.createdBy.fullName}» پذیرفته شد`,
          createdById: suggestion.createdById,
          ...approvalFor(input.userId),
        },
      });

      await tx.pamphletEditSuggestion.update({
        where: { id: suggestion.id },
        data: { appliedVersionId: version.id },
      });
      await tx.pamphlet.update({
        where: { id: suggestion.pamphletId },
        data: { updatedAt: new Date() },
      });
      const gain = Math.max(lineDiff(base.content, nextContent).addedCount, 1);
      await tx.contribution.upsert({
        where: {
          pamphletId_userId: { pamphletId: suggestion.pamphletId, userId: suggestion.createdById },
        },
        create: { pamphletId: suggestion.pamphletId, userId: suggestion.createdById, score: gain },
        update: { score: { increment: gain } },
      });

      return { versionNumber: version.versionNumber };
    })
  );

  // PL-13: the new version is approved — bookmarkers get notified (best-effort)
  await notifyBookmarkersOfApprovedVersion({
    pamphletId: suggestion.pamphletId,
    pamphletTitle: suggestion.pamphlet.title,
    versionNumber: decided.versionNumber,
    actorId: input.userId,
  });
  await notify({
    userId: suggestion.createdById,
    actorId: input.userId,
    type: "EDIT_SUGGESTION_DECIDED",
    title: "پیشنهاد اصلاح تو پذیرفته شد",
    body: `«${suggestion.pamphlet.title}» — نسخهٔ ${decided.versionNumber} با پیشنهاد تو ثبت شد و نامت کنارش می‌ماند.`,
    linkUrl: `#/pamphlet/${suggestion.pamphletId}`,
    relatedId: suggestion.id,
    relatedType: "pamphlet",
  });

  return { status: "ACCEPTED", appliedVersionNumber: decided.versionNumber };
}

// ---------- lazy sweep (14-day deadline) ----------

/** Apply-or-expire OPEN suggestions whose author deadline passed. Called from
 * the pamphlet detail read (same lazy pattern as ADR-0026's sweep) and from
 * the suggestions list. Never throws upward — the reader's page must win. */
export async function sweepEditSuggestions(pamphletId: string, now = new Date()): Promise<void> {
  try {
    const overdue = await db.pamphletEditSuggestion.findMany({
      where: { pamphletId, status: "OPEN", deadlineAt: { lt: now } },
      select: {
        id: true,
        createdById: true,
        selectedText: true,
        suggestedText: true,
        endorseCount: true,
        opposeCount: true,
        pamphlet: { select: { authorId: true, title: true } },
        createdBy: { select: { fullName: true } },
      },
    });

    for (const s of overdue) {
      const outcome = suggestionExpiryOutcome(s.endorseCount, s.opposeCount);

      if (outcome === "EXPIRE") {
        const claimed = await db.pamphletEditSuggestion.updateMany({
          where: { id: s.id, status: "OPEN" },
          data: { status: "EXPIRED", decidedAt: now },
        });
        if (claimed.count === 1) {
          await notify({
            userId: s.createdById,
            type: "EDIT_SUGGESTION_EXPIRED",
            title: "پیشنهاد اصلاح تو منقضی شد",
            body: `«${s.pamphlet.title}» — نویسنده در مهلت پاسخ نداد و رأی جامعه به اعمال نرسید؛ می‌توانی دوباره پیشنهاد بدهی.`,
            linkUrl: `#/pamphlet/${pamphletId}`,
            relatedId: s.id,
            relatedType: "pamphlet",
          });
        }
        continue;
      }

      // auto-apply: the same CAS-claim + transaction as an author accept,
      // with the sweep (no actor) as the decider and the «خودکار» label.
      try {
        const applied = await withBusyRetry(() =>
          db.$transaction(async (tx) => {
            const claim = await tx.pamphletEditSuggestion.updateMany({
              where: { id: s.id, status: "OPEN" },
              data: { status: "ACCEPTED", decidedAt: now, autoApplied: true },
            });
            if (claim.count === 0) return null;

            const base = await tx.pamphletVersion.findFirst({
              where: { pamphletId, ...approvedVersionWhere },
              orderBy: { versionNumber: "desc" },
            });
            if (!base) return null;
            const nextContent = applyTextSuggestion(
              base.content,
              s.selectedText,
              s.suggestedText
            );
            if (nextContent === null) {
              // anchor gone — auto-apply must never guess; record as expired
              await tx.pamphletEditSuggestion.updateMany({
                where: { id: s.id, status: "ACCEPTED", appliedVersionId: null },
                data: { status: "EXPIRED", autoApplied: false },
              });
              return null;
            }

            const maxVersion = await tx.pamphletVersion.aggregate({
              where: { pamphletId },
              _max: { versionNumber: true },
            });
            const nextNumber = (maxVersion._max.versionNumber ?? 0) + 1;
            const version = await tx.pamphletVersion.create({
              data: {
                pamphletId,
                versionNumber: nextNumber,
                content: nextContent,
                format: base.format,
                changeSummary: `اعمال خودکار پیشنهاد اصلاح از «${s.createdBy.fullName}» (مهلت نویسنده تمام شد)`,
                createdById: s.createdById,
                ...approvalFor(s.pamphlet.authorId),
              },
            });
            await tx.pamphletEditSuggestion.update({
              where: { id: s.id },
              data: { appliedVersionId: version.id },
            });
            await tx.pamphlet.update({
              where: { id: pamphletId },
              data: { updatedAt: now },
            });
            const gain = Math.max(lineDiff(base.content, nextContent).addedCount, 1);
            await tx.contribution.upsert({
              where: {
                pamphletId_userId: { pamphletId, userId: s.createdById },
              },
              create: { pamphletId, userId: s.createdById, score: gain },
              update: { score: { increment: gain } },
            });

            // notifications are sent after the transaction commits
            return { versionNumber: version.versionNumber, pamphletTitle: s.pamphlet.title };
          })
        );

        if (applied) {
          // PL-13: bookmarkers of the target see the new approved version
          await notifyBookmarkersOfApprovedVersion({
            pamphletId,
            pamphletTitle: applied.pamphletTitle,
            versionNumber: applied.versionNumber,
            actorId: undefined,
          });
          await notify({
            userId: s.createdById,
            type: "EDIT_SUGGESTION_AUTO_APPLIED",
            title: "پیشنهاد اصلاح تو خودکار اعمال شد",
            body: `«${applied.pamphletTitle}» — نویسنده در مهلت پاسخ نداد؛ رأی جامعه پیشنهادت را اعمال کرد و نامت در نسخهٔ ${applied.versionNumber} می‌ماند.`,
            linkUrl: `#/pamphlet/${pamphletId}`,
            relatedId: s.id,
            relatedType: "pamphlet",
          });
          await notify({
            userId: s.pamphlet.authorId,
            type: "EDIT_SUGGESTION_AUTO_APPLIED",
            title: "یک پیشنهاد اصلاح خودکار اعمال شد",
            body: `«${applied.pamphletTitle}» — مهلتت تمام شد و رأی جامعه پیشنهاد را اعمال کرد؛ می‌توانی در «نسخه‌ها» برگردانی.`,
            linkUrl: `#/pamphlet/${pamphletId}`,
            relatedId: s.id,
            relatedType: "pamphlet",
          });
        }
      } catch (e) {
        // next sweep retries; a busy DB must not half-apply (tx rolls back)
        console.error("sweepEditSuggestions apply failed:", e);
      }
    }
  } catch (e) {
    console.error("sweepEditSuggestions failed:", e);
  }
}
