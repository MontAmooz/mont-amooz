// Unit tests — src/lib/server/feedback.ts (P99 / ADR-0026): evidence gate,
// value validation, aggregation, and the suggestion slot state machine.
import { describe, test, expect } from "vitest";
import {
  aggregateField,
  conflictsWithStored,
  countValidVotes,
  evidenceOk,
  nextSuggestionAction,
  parseFeedbackValue,
  parseEvidence,
  type FeedbackRow,
} from "@/lib/server/feedback";

const OK_EVIDENCE = JSON.stringify({ readingSeconds: 45, scrollPercent: 20 });
const WEAK_EVIDENCE = JSON.stringify({ readingSeconds: 5, scrollPercent: 3 });

const rows = (...r: [string, string, string | null][]): FeedbackRow[] =>
  r.map(([questionKey, value, evidence]) => ({ questionKey, value, evidence }));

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
  test("«هنوز نمی‌دونم» is counted separately, not as a resolution vote", () => {
    const r = rows(
      ["SUBJECT", JSON.stringify("هنوز نمی‌دونم"), OK_EVIDENCE],
      ["SUBJECT", JSON.stringify("حسابان"), OK_EVIDENCE],
      ["SUBJECT", JSON.stringify("حسابان"), OK_EVIDENCE]
    );
    const { counts, validCount, unsureCount } = countValidVotes(r, "SUBJECT");
    expect(validCount).toBe(3);
    expect(unsureCount).toBe(1);
    expect(counts["حسابان"]).toBe(2);
    expect(counts["هنوز نمی‌دونم"]).toBeUndefined();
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
  test("live PENDING slot is updated in place", () => {
    expect(nextSuggestionAction({ agg: strong, stored: null, slot })).toEqual({
      action: "update",
      value: "حسابان",
      votes: 10,
    });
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
});
