// مُنت‌آموز — P99 (ADR-0026) — community feedback core: validation, aggregation,
// suggestion lifecycle. Pure helpers live here so unit tests can hit them
// without a server; the API routes wrap them.
import { db } from "@/lib/db";
import {
  FEEDBACK_AUTHOR_DEADLINE_DAYS,
  FEEDBACK_MAJORITY_RATIO,
  FEEDBACK_QUESTIONS,
  FEEDBACK_QUESTION_KEYS,
  FEEDBACK_MIN_READING_SECONDS,
  FEEDBACK_MIN_SCROLL_PERCENT,
  FEEDBACK_MIN_VALID_VOTES,
  FEEDBACK_PUBLIC_MIN_VOTES,
  FEEDBACK_REOPEN_VOTE_GAP,
  FEEDBACK_UNSURE_VALUE,
  type FeedbackQuestionKey,
} from "@/lib/constants";
import { notify } from "./notify";

export type TaxonomyField = "subject" | "teachingMethod" | "difficulty";

export interface Evidence {
  readingSeconds: number;
  scrollPercent: number;
}

/** The reading witness gate: 30s OR 15% scroll (P99 «رأی با شاهد مطالعه»). */
export function evidenceOk(e: Evidence | null | undefined): boolean {
  if (!e) return false;
  const s = Number.isFinite(e.readingSeconds) ? Math.max(0, Math.floor(e.readingSeconds)) : 0;
  const p = Number.isFinite(e.scrollPercent) ? Math.max(0, Math.floor(e.scrollPercent)) : 0;
  return s >= FEEDBACK_MIN_READING_SECONDS || p >= FEEDBACK_MIN_SCROLL_PERCENT;
}

/** Validate one answer against its question def → stored JSON, or null. */
export function parseFeedbackValue(key: FeedbackQuestionKey, raw: unknown): string | null {
  const def = FEEDBACK_QUESTIONS[key];
  if (!def) return null;
  if (def.multi) {
    if (!Array.isArray(raw)) return null;
    const picked = raw
      .filter((v): v is string => typeof v === "string")
      .filter((v) => def.options.includes(v));
    // dedupe, keep order, drop empty
    const unique = [...new Set(picked.filter((v) => v.length > 0))];
    if (unique.length === 0 || unique.length > def.options.length) return null;
    return JSON.stringify(unique);
  }
  if (typeof raw !== "string" || !def.options.includes(raw)) return null;
  return JSON.stringify(raw);
}

export function parseFeedbackJson(value: string | null | undefined): string | string[] | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (typeof parsed === "string") return parsed;
    if (Array.isArray(parsed) && parsed.every((v) => typeof v === "string")) {
      return parsed as string[];
    }
    return null;
  } catch {
    return null;
  }
}

export interface FeedbackRow {
  questionKey: string;
  value: string;
  evidence: string | null;
}

/** Parse a row's evidence JSON defensively. */
export function parseEvidence(raw: string | null | undefined): Evidence | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      !!parsed && typeof parsed === "object" &&
      typeof (parsed as Evidence).readingSeconds === "number" &&
      typeof (parsed as Evidence).scrollPercent === "number"
    ) {
      return parsed as Evidence;
    }
    return null;
  } catch {
    return null;
  }
}

export type FeedbackCounts = Record<string, number>;

/** Count valid (evidence-passing) answers of one question. «هنوز نمی‌دونم» is
 * NOT a vote about which value is right — it is excluded from validCount and
 * from the majority denominator entirely (reported separately as unsureCount),
 * so it can never dilute or block a community decision (review finding). */
export function countValidVotes(rows: FeedbackRow[], key: FeedbackQuestionKey): {
  counts: FeedbackCounts;
  validCount: number;
  unsureCount: number;
} {
  const def = FEEDBACK_QUESTIONS[key];
  const counts: FeedbackCounts = {};
  let validCount = 0;
  let unsureCount = 0;
  for (const row of rows) {
    if (row.questionKey !== key) continue;
    const evidence = parseEvidence(row.evidence);
    if (!evidenceOk(evidence)) continue;
    const parsed = parseFeedbackJson(row.value);
    if (parsed === null) continue;
    if (def.multi) {
      validCount += 1;
      for (const v of parsed as string[]) counts[v] = (counts[v] ?? 0) + 1;
    } else {
      const v = parsed as string;
      if (key === "SUBJECT" && v === FEEDBACK_UNSURE_VALUE) {
        unsureCount += 1;
        continue;
      }
      validCount += 1;
      counts[v] = (counts[v] ?? 0) + 1;
    }
  }
  return { counts, validCount, unsureCount };
}

export interface FieldAggregate {
  validCount: number;
  top: string | null;
  topPercent: number | null;
}

/** Majority of one field's question: top option ≥ FEEDBACK_MAJORITY_RATIO. */
export function aggregateField(rows: FeedbackRow[], key: FeedbackQuestionKey): FieldAggregate {
  const { counts, validCount } = countValidVotes(rows, key);
  let top: string | null = null;
  let topCount = 0;
  for (const [option, n] of Object.entries(counts)) {
    if (n > topCount) {
      top = option;
      topCount = n;
    }
  }
  if (!top || validCount < FEEDBACK_PUBLIC_MIN_VOTES) {
    return { validCount, top: null, topPercent: null };
  }
  return {
    validCount,
    top,
    topPercent: Math.round((topCount / validCount) * 100),
  };
}

/** True when the majority disagrees with what the pamphlet says (or it is null). */
export function conflictsWithStored(
  agg: FieldAggregate,
  stored: string | null | undefined
): boolean {
  return agg.top !== null && (stored === null || stored === undefined || stored !== agg.top);
}

export type SuggestionStatus = "PENDING" | "APPLIED" | "DISMISSED";

export type SuggestionRow = {
  id: string;
  pamphletId: string;
  field: string;
  proposedValue: string;
  validVoteCount: number;
  status: string;
  createdAt: Date;
  updatedAt?: Date;
} | null;

/** Decide what the (pamphlet, field) suggestion slot should be after a write.
 * Pure: takes the current slot + the aggregate, returns the next slot state
 * (or "noop"). Single slot per field — see ADR-0026 §4.
 * - a live PENDING slot is closed ("close") whenever the community no longer
 *   supports a change (no top, majority moved back, or support fell below
 *   FEEDBACK_MAJORITY_RATIO) — a stale proposal must never auto-apply later
 * - creating/renewing a proposal requires ≥ FEEDBACK_MAJORITY_RATIO support
 * - a resolved slot reopens only after FEEDBACK_REOPEN_VOTE_GAP new votes */
export function nextSuggestionAction(input: {
  agg: FieldAggregate;
  stored: string | null | undefined;
  slot: SuggestionRow;
}): { action: "noop" } | { action: "create"; value: string; votes: number } | { action: "update"; value: string; votes: number } | { action: "close" } {
  const { agg, stored, slot } = input;
  if (agg.top === null || !conflictsWithStored(agg, stored)) {
    if (slot && slot.status === "PENDING") return { action: "close" };
    return { action: "noop" };
  }
  if (agg.validCount < FEEDBACK_MIN_VALID_VOTES) return { action: "noop" };
  // ADR-0026 §4 — the proposal needs real majority support (≥60%), not just
  // plurality
  if ((agg.topPercent ?? 0) < FEEDBACK_MAJORITY_RATIO * 100) {
    if (slot && slot.status === "PENDING") return { action: "close" };
    return { action: "noop" };
  }

  // live PENDING slot: keep it fresh (value/count may have moved)
  if (slot && slot.status === "PENDING") {
    if (slot.proposedValue !== agg.top || slot.validVoteCount !== agg.validCount) {
      return { action: "update", value: agg.top, votes: agg.validCount };
    }
    return { action: "noop" };
  }
  // resolved slot: only reopen after FEEDBACK_REOPEN_VOTE_GAP new votes
  if (slot && agg.validCount < slot.validVoteCount + FEEDBACK_REOPEN_VOTE_GAP) {
    return { action: "noop" };
  }
  return slot
    ? { action: "update", value: agg.top, votes: agg.validCount }
    : { action: "create", value: agg.top, votes: agg.validCount };
}

/** Subject label shown to the author in the suggestion notification. */
export function fieldFaName(field: TaxonomyField): string {
  return field === "subject" ? "درس" : field === "teachingMethod" ? "روش تدریس" : "سطح دشواری";
}

/** Run the aggregate → suggestion pipeline for one pamphlet after a vote write.
 * Best-effort by design: a failure must never break the vote the reader cast. */
export async function refreshSuggestions(pamphletId: string, actorId: string): Promise<void> {
  try {
    // deadline sweep FIRST, so the taxonomy read below reflects auto-applied
    // values (finding: stale-read race resurrecting an applied suggestion)
    await autoApplyExpired(pamphletId);

    const pamphlet = await db.pamphlet.findUnique({
      where: { id: pamphletId },
      select: {
        id: true,
        authorId: true,
        subject: true,
        teachingMethod: true,
        difficulty: true,
      },
    });
    if (!pamphlet) return;
    const rows = await db.pamphletFeedback.findMany({
      where: { pamphletId },
      select: { questionKey: true, value: true, evidence: true },
    });

    for (const [key, def] of Object.entries(FEEDBACK_QUESTIONS)) {
      if (!def.field) continue;
      const field = def.field;
      const agg = aggregateField(
        rows,
        key as FeedbackQuestionKey
      );
      const slot = await db.pamphletSuggestion.findUnique({
        where: { pamphletId_field: { pamphletId, field } },
      });
      const action = nextSuggestionAction({ agg, stored: pamphlet[field], slot });
      if (action.action === "noop") continue;

      if (action.action === "close") {
        // the majority moved back to the stored value — retire the stale
        // proposal silently (no notification; the author decided nothing)
        await db.pamphletSuggestion.updateMany({
          where: { pamphletId, field, status: "PENDING" },
          data: { status: "DISMISSED", resolvedAt: new Date(), resolvedById: null },
        });
        continue;
      }

      const createData = {
        pamphletId,
        field,
        proposedValue: action.value,
        validVoteCount: action.votes,
        status: "PENDING" as const,
      };
      const updateData = {
        proposedValue: action.value,
        validVoteCount: action.votes,
        status: "PENDING" as const,
        resolvedAt: null,
        resolvedById: null,
      };
      const suggestion = await db.pamphletSuggestion.upsert({
        where: { pamphletId_field: { pamphletId, field } },
        create: createData,
        update: updateData,
      });
      // notify once per proposal: on create, on reopen of a resolved slot
      // (the author must know their declined/expired proposal is live again —
      // review N1), or when the majority VALUE changes. A pure vote-count
      // refresh of the same live proposal stays silent.
      const mustNotify =
        action.action === "create" ||
        !slot ||
        slot.status !== "PENDING" ||
        slot.proposedValue !== action.value;
      if (mustNotify) {
        await notify({
          userId: pamphlet.authorId,
          actorId,
          type: "FEEDBACK_SUGGESTION",
          title: "جامعه یک پیشنهاد برای جزوه‌ات دارد",
          body: `رأی‌های معتبر می‌گویند «${fieldFaName(field)}: ${action.value}» (${Math.round(
            (action.votes / Math.max(agg.validCount, 1)) * 100
          )}٪). تأیید یا رد کن؛ بعد از ۱۴ روز خودش اعمال می‌شود.`,
          linkUrl: `#/pamphlet/${pamphletId}`,
          relatedId: suggestion.id,
          relatedType: "pamphlet",
        });
      }
    }
  } catch (e) {
    console.error("refreshSuggestions failed:", e);
  }
}

/** Auto-apply PENDING suggestions past the author deadline (14 days since the
 * proposal was last refreshed — updatedAt, not createdAt, so a renewed
 * proposal gets its own full window). */
export async function autoApplyExpired(pamphletId: string, now = new Date()): Promise<void> {
  const cutoff = new Date(now.getTime() - FEEDBACK_AUTHOR_DEADLINE_DAYS * 24 * 3600 * 1000);
  const expired = await db.pamphletSuggestion.findMany({
    where: { pamphletId, status: "PENDING", updatedAt: { lt: cutoff } },
  });
  for (const s of expired) {
    await applySuggestion(s.pamphletId, s.field as TaxonomyField, s.proposedValue, {
      status: "APPLIED",
      resolvedById: null,
      notifyAuthor: true,
      auto: true,
    });
  }
}

/** Close the slot (APPLIED = value written; DISMISSED = value untouched).
 * Only an APPLIED resolution may write the proposed value into the pamphlet —
 * a dismissal must never change stored data (review finding on the first
 * version, which wrote the value unconditionally). */
export async function applySuggestion(
  pamphletId: string,
  field: TaxonomyField,
  proposedValue: string,
  opts: {
    status: SuggestionStatus;
    resolvedById: string | null;
    notifyAuthor: boolean;
    auto?: boolean;
  }
): Promise<void> {
  const pamphlet = await db.pamphlet.findUnique({
    where: { id: pamphletId },
    select: { authorId: true },
  });
  if (!pamphlet) return;
  if (opts.status === "APPLIED") {
    await db.pamphlet.update({
      where: { id: pamphletId },
      data: { [field]: proposedValue },
    });
  }
  await db.pamphletSuggestion.updateMany({
    where: { pamphletId, field, status: "PENDING" },
    data: {
      status: opts.status,
      resolvedAt: new Date(),
      resolvedById: opts.resolvedById,
    },
  });
  if (opts.notifyAuthor) {
    await notify({
      userId: pamphlet.authorId,
      type: opts.auto ? "FEEDBACK_SUGGESTION_AUTO_APPLIED" : "FEEDBACK_SUGGESTION_APPLIED",
      title: opts.auto ? "پیشنهاد جامعه خودکار اعمال شد" : "پیشنهاد جامعه اعمال شد",
      body: `«${fieldFaName(field)}: ${proposedValue}» روی جزوه ثبت شد.`,
      linkUrl: `#/pamphlet/${pamphletId}`,
      relatedId: pamphletId,
      relatedType: "pamphlet",
    });
  }
}

export { FEEDBACK_QUESTION_KEYS };
