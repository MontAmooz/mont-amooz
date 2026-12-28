// Unit tests — src/lib/server/feedback.ts (P99 / ADR-0026): evidence gate,
// value validation, aggregation, and the suggestion slot state machine.
import { describe, test, expect, vi, beforeEach } from "vitest";
import {
  aggregateField,
  autoApplyExpired,
  applySuggestion,
  conflictsWithStored,
  countValidVotes,
  evidenceOk,
  nextSuggestionAction,
  parseFeedbackValue,
  parseEvidence,
  refreshSuggestions,
  type FeedbackRow,
} from "@/lib/server/feedback";

vi.mock("@/lib/db", () => ({
  db: {
    pamphlet: { findUnique: vi.fn(), update: vi.fn() },
    pamphletFeedback: { findMany: vi.fn() },
    pamphletSuggestion: { findUnique: vi.fn(), upsert: vi.fn(), updateMany: vi.fn(), findMany: vi.fn() },
  },
}));
vi.mock("@/lib/server/notify", () => ({ notify: vi.fn() }));
import { db } from "@/lib/db";
import { notify } from "@/lib/server/notify";

const pamphletUpdate = db.pamphlet.update as unknown as ReturnType<typeof vi.fn>;
const suggestionUpdateMany = db.pamphletSuggestion.updateMany as unknown as ReturnType<typeof vi.fn>;
const suggestionFindMany = db.pamphletSuggestion.findMany as unknown as ReturnType<typeof vi.fn>;
const pamphletFindUnique = db.pamphlet.findUnique as unknown as ReturnType<typeof vi.fn>;
const notifyMock = notify as unknown as ReturnType<typeof vi.fn>;

const OK_EVIDENCE = JSON.stringify({ readingSeconds: 45, scrollPercent: 20 });
const WEAK_EVIDENCE = JSON.stringify({ readingSeconds: 5, scrollPercent: 3 });

const rows = (...r: [string, string, string | null][]): FeedbackRow[] =>
  r.map(([questionKey, value, evidence]) => ({ questionKey, value, evidence }));

describe("applySuggestion (review #1: dismissal never writes)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pamphletFindUnique.mockResolvedValue({ authorId: "author-1" });
    suggestionUpdateMany.mockResolvedValue({ count: 1 });
    notifyMock.mockResolvedValue(undefined);
  });

  test("APPLIED writes the proposed value into the pamphlet", async () => {
    await applySuggestion("p1", "subject", "حسابان", {
      status: "APPLIED",
      resolvedById: "author-1",
      notifyAuthor: false,
    });
    expect(pamphletUpdate).toHaveBeenCalledWith({ where: { id: "p1" }, data: { subject: "حسابان" } });
  });

  test("DISMISSED touches only the slot — the stored value is untouched", async () => {
    await applySuggestion("p1", "subject", "شیمی", {
      status: "DISMISSED",
      resolvedById: "author-1",
      notifyAuthor: false,
    });
    expect(pamphletUpdate).not.toHaveBeenCalled();
    expect(suggestionUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { pamphletId: "p1", field: "subject", status: "PENDING" },
        data: expect.objectContaining({ status: "DISMISSED" }),
      })
    );
  });
});

describe("autoApplyExpired (review #5: deadline on updatedAt)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pamphletFindUnique.mockResolvedValue({ authorId: "author-1" });
    suggestionUpdateMany.mockResolvedValue({ count: 1 });
    notifyMock.mockResolvedValue(undefined);
  });

  test("selects expired PENDING slots by updatedAt, not createdAt", async () => {
    suggestionFindMany.mockResolvedValue([]);
    await autoApplyExpired("p1", new Date("2026-12-28T12:00:00Z"));
    expect(suggestionFindMany).toHaveBeenCalledWith({
      where: {
        pamphletId: "p1",
        status: "PENDING",
        updatedAt: { lt: new Date("2026-12-14T12:00:00Z") },
      },
    });
  });

  test("each expired slot auto-applies its value and notifies the author once", async () => {
    suggestionFindMany.mockResolvedValue([
      { pamphletId: "p1", field: "subject", proposedValue: "حسابان" },
    ]);
    await autoApplyExpired("p1", new Date("2026-12-28T12:00:00Z"));
    expect(pamphletUpdate).toHaveBeenCalledWith({ where: { id: "p1" }, data: { subject: "حسابان" } });
    expect(notifyMock).toHaveBeenCalledTimes(1);
    expect(notifyMock).toHaveBeenCalledWith(expect.objectContaining({ type: "FEEDBACK_SUGGESTION_AUTO_APPLIED" }));
  });
});

describe("refreshSuggestions — reopen notification (review N1)", () => {
  const feedbackFindMany = db.pamphletFeedback.findMany as unknown as ReturnType<typeof vi.fn>;
  const suggestionFindUnique = db.pamphletSuggestion.findUnique as unknown as ReturnType<typeof vi.fn>;
  const suggestionUpsert = db.pamphletSuggestion.upsert as unknown as ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    suggestionUpdateMany.mockResolvedValue({ count: 1 });
    notifyMock.mockResolvedValue(undefined);
    feedbackFindMany.mockResolvedValue([]);
    suggestionFindMany.mockResolvedValue([]); // no expired slots in the sweep
  });

  test("reopening a DISMISSED slot with the same value still notifies the author", async () => {
    // 12 valid حسابان votes vs stored ریاضی; slot was DISMISSED at 2 votes → reopen
    feedbackFindMany.mockResolvedValue(
      Array.from({ length: 12 }, () => ({
        questionKey: "SUBJECT",
        value: JSON.stringify("حسابان"),
        evidence: OK_EVIDENCE,
      }))
    );
    pamphletFindUnique.mockResolvedValue({
      id: "p1",
      authorId: "author-1",
      subject: "ریاضی",
      teachingMethod: "مفهومی",
      difficulty: "متوسط",
    });
    suggestionFindUnique.mockResolvedValue({
      id: "s1",
      pamphletId: "p1",
      field: "subject",
      proposedValue: "حسابان",
      validVoteCount: 2,
      status: "DISMISSED",
      createdAt: new Date(),
    });
    suggestionUpsert.mockResolvedValue({ id: "s1" });

    await refreshSuggestions("p1", "voter-1");

    expect(suggestionUpsert).toHaveBeenCalled();
    expect(notifyMock).toHaveBeenCalledTimes(1);
    expect(notifyMock).toHaveBeenCalledWith(
      expect.objectContaining({ type: "FEEDBACK_SUGGESTION", userId: "author-1" })
    );
  });
});

describe("evidenceOk", () => {
  test("passes with 30s reading time", () => {
    expect(evidenceOk({ readingSeconds: 30, scrollPercent: 0 })).toBe(true);
  });
  test("passes with 15% scroll", () => {
    expect(evidenceOk({ readingSeconds: 0, scrollPercent: 15 })).toBe(true);
  });
  test("fails below both thresholds and on missing/garbage evidence", () => {
    expect(evidenceOk({ readingSeconds: 10, scrollPercent: 5 })).toBe(false);
    expect(evidenceOk(null)).toBe(false);
    expect(evidenceOk(undefined)).toBe(false);
  });
  test("parseEvidence rejects malformed JSON", () => {
    expect(parseEvidence("not-json")).toBe(null);
    expect(parseEvidence(OK_EVIDENCE)).toEqual({ readingSeconds: 45, scrollPercent: 20 });
  });
});

describe("parseFeedbackValue", () => {
  test("single-choice accepts only listed options", () => {
    expect(parseFeedbackValue("HELPFUL", "بله")).toBe(JSON.stringify("بله"));
    expect(parseFeedbackValue("HELPFUL", "شاید")).toBe(null);
    expect(parseFeedbackValue("SUBJECT", "حسابان")).toBe(JSON.stringify("حسابان"));
  });
  test("multi-choice dedupes and rejects unknown options", () => {
    expect(parseFeedbackValue("FLAWS", ["غلط تایپی", "غلط تایپی", "قدیمیه"])).toBe(
      JSON.stringify(["غلط تایپی", "قدیمیه"])
    );
    expect(parseFeedbackValue("FLAWS", ["اسپم"])).toBe(null);
    expect(parseFeedbackValue("FLAWS", [])).toBe(null);
    expect(parseFeedbackValue("FLAWS", "غلط تایپی")).toBe(null); // array required
  });
});

describe("countValidVotes / aggregateField", () => {
  test("weak evidence never counts toward the aggregate", () => {
    const r = rows(
      ["SUBJECT", JSON.stringify("حسابان"), WEAK_EVIDENCE],
      ["SUBJECT", JSON.stringify("ریاضی"), OK_EVIDENCE],
      ["SUBJECT", JSON.stringify("ریاضی"), OK_EVIDENCE],
      ["SUBJECT", JSON.stringify("ریاضی"), OK_EVIDENCE]
    );
    const agg = aggregateField(r, "SUBJECT");
    expect(agg.validCount).toBe(3); // the weak vote is excluded
    expect(agg.top).toBe("ریاضی");
    expect(agg.topPercent).toBe(100);
  });
  test("«هنوز نمی‌دونم» is not a resolution vote: excluded from validCount and the denominator", () => {
    const r = rows(
      ["SUBJECT", JSON.stringify("هنوز نمی‌دونم"), OK_EVIDENCE],
      ["SUBJECT", JSON.stringify("حسابان"), OK_EVIDENCE],
      ["SUBJECT", JSON.stringify("حسابان"), OK_EVIDENCE]
    );
    const { counts, validCount, unsureCount } = countValidVotes(r, "SUBJECT");
    expect(validCount).toBe(2); // unsure excluded from the denominator
    expect(unsureCount).toBe(1);
    expect(counts["حسابان"]).toBe(2);
    expect(counts["هنوز نمی‌دونم"]).toBeUndefined();
    // 2 real votes < the public threshold → top still hidden
    const agg = aggregateField(r, "SUBJECT");
    expect(agg.top).toBe(null);
  });
  test("top is hidden until FEEDBACK_PUBLIC_MIN_VOTES", () => {
    const r = rows(
      ["DIFFICULTY", JSON.stringify("متوسط"), OK_EVIDENCE],
      ["DIFFICULTY", JSON.stringify("متوسط"), OK_EVIDENCE]
    );
    const agg = aggregateField(r, "DIFFICULTY");
    expect(agg.top).toBe(null);
    expect(agg.topPercent).toBe(null);
    expect(agg.validCount).toBe(2);
  });
});

describe("conflictsWithStored", () => {
  test("conflicts when majority differs from the stored value or it is null", () => {
    const agg = { validCount: 10, top: "حسابان", topPercent: 80 };
    expect(conflictsWithStored(agg, "ریاضی")).toBe(true);
    expect(conflictsWithStored(agg, null)).toBe(true);
    expect(conflictsWithStored(agg, "حسابان")).toBe(false);
    const none = { validCount: 10, top: null, topPercent: null };
    expect(conflictsWithStored(none, "ریاضی")).toBe(false);
  });
});

describe("nextSuggestionAction (slot state machine)", () => {
  const strong = { validCount: 10, top: "حسابان", topPercent: 80 };
  const slot = {
    id: "s1",
    pamphletId: "p1",
    field: "subject",
    proposedValue: "ریاضی",
    validVoteCount: 10,
    status: "PENDING",
    createdAt: new Date(),
  };

  test("below the valid-vote threshold → noop", () => {
    expect(nextSuggestionAction({ agg: { ...strong, validCount: 9 }, stored: null, slot: null })).toEqual({ action: "noop" });
  });
  test("no conflict → noop", () => {
    expect(nextSuggestionAction({ agg: strong, stored: "حسابان", slot: null })).toEqual({ action: "noop" });
  });
  test("fresh conflict above the threshold → create", () => {
    expect(nextSuggestionAction({ agg: strong, stored: null, slot: null })).toEqual({
      action: "create",
      value: "حسابان",
      votes: 10,
    });
  });
  test("live PENDING slot is updated in place (value or vote count moved)", () => {
    expect(nextSuggestionAction({ agg: strong, stored: null, slot })).toEqual({
      action: "update",
      value: "حسابان",
      votes: 10,
    });
    // same value + same count → noop (no notification spam either)
    expect(
      nextSuggestionAction({ agg: strong, stored: null, slot: { ...slot, proposedValue: "حسابان" } })
    ).toEqual({ action: "noop" });
  });

  test("support below FEEDBACK_MAJORITY_RATIO never creates and closes a live PENDING slot", () => {
    const split = { validCount: 10, top: "حسابان", topPercent: 50 };
    expect(nextSuggestionAction({ agg: split, stored: null, slot: null })).toEqual({ action: "noop" });
    expect(nextSuggestionAction({ agg: split, stored: null, slot })).toEqual({ action: "close" });
  });
  test("a resolved slot reopens only after FEEDBACK_REOPEN_VOTE_GAP new votes", () => {
    const dismissed = { ...slot, status: "DISMISSED" };
    // 10 votes at resolution, gap is 10 → 10 < 20 → noop
    expect(nextSuggestionAction({ agg: strong, stored: null, slot: dismissed })).toEqual({ action: "noop" });
    // 20 valid votes → reopen (update path, single slot)
    expect(
      nextSuggestionAction({ agg: { ...strong, validCount: 20 }, stored: null, slot: dismissed })
    ).toEqual({ action: "update", value: "حسابان", votes: 20 });
  });

  test("a live PENDING slot whose majority moved back to the stored value is closed (review #4)", () => {
    // slot proposes حسابان; the community later flips back to the stored ریاضی
    const backToStored = { validCount: 12, top: "ریاضی", topPercent: 70 };
    expect(nextSuggestionAction({ agg: backToStored, stored: "ریاضی", slot })).toEqual({ action: "close" });
    // a resolved slot in the same situation stays untouched
    const dismissed = { ...slot, status: "DISMISSED" };
    expect(nextSuggestionAction({ agg: backToStored, stored: "ریاضی", slot: dismissed })).toEqual({ action: "noop" });
  });
});
