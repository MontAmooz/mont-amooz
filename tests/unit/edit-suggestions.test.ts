// Unit tests — src/lib/server/edit-suggestions.ts (موج ۱ بازطراحی / ADR-0028):
// anchor replacement, expiry decision, the create guards and the lazy sweep
// (CAS auto-apply vs plain expiry).
import { describe, test, expect, vi, beforeEach } from "vitest";
import {
  applyTextSuggestion,
  createEditSuggestion,
  EditSuggestionError,
  suggestionExpiryOutcome,
  sweepEditSuggestions,
} from "@/lib/server/edit-suggestions";

vi.mock("@/lib/db", () => ({
  db: {
    pamphlet: { findUnique: vi.fn(), update: vi.fn() },
    pamphletEditSuggestion: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    pamphletEditSuggestionVote: { upsert: vi.fn(), groupBy: vi.fn() },
    pamphletVersion: { findFirst: vi.fn(), aggregate: vi.fn(), create: vi.fn() },
    contribution: { upsert: vi.fn() },
    $transaction: vi.fn(),
  },
}));
vi.mock("@/lib/server/notify", () => ({ notify: vi.fn() }));
vi.mock("@/lib/server/version-notify", () => ({
  notifyBookmarkersOfApprovedVersion: vi.fn(),
}));
vi.mock("@/lib/server/access", () => ({ canReadPamphlet: vi.fn() }));
vi.mock("@/lib/server/rate-limit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server/rate-limit")>();
  return { ...actual, checkRateLimit: vi.fn() };
});
import { db } from "@/lib/db";
import { notify } from "@/lib/server/notify";
import { notifyBookmarkersOfApprovedVersion } from "@/lib/server/version-notify";
import { canReadPamphlet } from "@/lib/server/access";
import { checkRateLimit } from "@/lib/server/rate-limit";

const pamphletFindUnique = db.pamphlet.findUnique as unknown as ReturnType<typeof vi.fn>;
const suggestionFindMany = db.pamphletEditSuggestion.findMany as unknown as ReturnType<
  typeof vi.fn
>;
const suggestionCreate = db.pamphletEditSuggestion.create as unknown as ReturnType<typeof vi.fn>;
const suggestionUpdateMany = db.pamphletEditSuggestion.updateMany as unknown as ReturnType<
  typeof vi.fn
>;
const notifyMock = notify as unknown as ReturnType<typeof vi.fn>;
const bookmarkersMock = notifyBookmarkersOfApprovedVersion as unknown as ReturnType<
  typeof vi.fn
>;
const canReadMock = canReadPamphlet as unknown as ReturnType<typeof vi.fn>;
const rateLimitMock = checkRateLimit as unknown as ReturnType<typeof vi.fn>;

const transactionMock = db.$transaction as unknown as ReturnType<typeof vi.fn>;
// the interactive transaction gets the same mock delegates as its `tx`
const tx = db as unknown as Record<string, Record<string, ReturnType<typeof vi.fn>>>;

// ---------- pure helpers ----------

describe("applyTextSuggestion", () => {
  test("replaces the first exact occurrence", () => {
    const content = "الف ب ج الف";
    expect(applyTextSuggestion(content, "الف", "X")).toBe("X ب ج الف");
  });

  test("falls back to the trimmed anchor (whitespace drift)", () => {
    expect(applyTextSuggestion("الف  ب", "الف", "Y")).toBe("Y  ب");
  });

  test("anchor gone → null (the caller answers 409, never guesses)", () => {
    expect(applyTextSuggestion("متن تازه", "متن قدیم", "X")).toBeNull();
  });

  test("replacement at the very start and end", () => {
    expect(applyTextSuggestion("اول", "اول", "A")).toBe("A");
    expect(applyTextSuggestion("متن آخر", "آخر", "Z")).toBe("متن Z");
  });
});

describe("suggestionExpiryOutcome (ADR-0028 §۴ — جزئیات عامل)", () => {
  test("no votes → plain expiry, never apply", () => {
    expect(suggestionExpiryOutcome(0, 0)).toBe("EXPIRE");
  });

  test("few endorsements → expire", () => {
    expect(suggestionExpiryOutcome(2, 0)).toBe("EXPIRE");
  });

  test("≥3 endorsements with a majority → auto-apply", () => {
    expect(suggestionExpiryOutcome(3, 0)).toBe("APPLY");
    expect(suggestionExpiryOutcome(4, 2)).toBe("APPLY");
  });

  test("endorsements exist but the majority is missing → expire", () => {
    expect(suggestionExpiryOutcome(3, 4)).toBe("EXPIRE");
  });
});

// ---------- create guards ----------

describe("createEditSuggestion", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rateLimitMock.mockResolvedValue(undefined);
    canReadMock.mockResolvedValue({ canRead: true });
    notifyMock.mockResolvedValue(undefined);
    suggestionCreate.mockImplementation((args: { data: { deadlineAt: Date } }) =>
      Promise.resolve({ id: "s1", ...args.data })
    );
  });

  test("author cannot suggest — direct edit is the author path", async () => {
    pamphletFindUnique.mockResolvedValue({ authorId: "u1", title: "جزوه" });
    await expect(
      createEditSuggestion({
        pamphletId: "p1",
        userId: "u1",
        selectedText: "متن نشان‌شده",
        suggestedText: "جانشین",
      })
    ).rejects.toMatchObject({
      message: "نویسندهٔ جزوه می‌تواند مستقیم ویرایش کند؛ پیشنهاد اصلاح برای خواننده‌هاست",
      status: 400,
    });
  });

  test("unreadable pamphlet → 404", async () => {
    canReadMock.mockResolvedValue({ canRead: false });
    await expect(
      createEditSuggestion({
        pamphletId: "p1",
        userId: "u2",
        selectedText: "متن نشان‌شده",
        suggestedText: "جانشین",
      })
    ).rejects.toMatchObject({ message: "جزوه پیدا نشد", status: 404 });
  });

  test("no approved version yet → 400", async () => {
    pamphletFindUnique.mockResolvedValue({ authorId: "author-1", title: "جزوه" });
    (db.pamphletVersion.findFirst as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    await expect(
      createEditSuggestion({
        pamphletId: "p1",
        userId: "u2",
        selectedText: "متن نشان‌شده",
        suggestedText: "جانشین",
      })
    ).rejects.toMatchObject({ message: "این جزوه هنوز نسخهٔ تأییدشده ندارد", status: 400 });
  });

  test("anchor missing in the current content → 400", async () => {
    pamphletFindUnique.mockResolvedValue({ authorId: "author-1", title: "جزوه" });
    (db.pamphletVersion.findFirst as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "v1",
      versionNumber: 1,
      content: "متن دیگر",
    });
    await expect(
      createEditSuggestion({
        pamphletId: "p1",
        userId: "u2",
        selectedText: "متن نشان‌شده",
        suggestedText: "جانشین",
      })
    ).rejects.toMatchObject({ message: "متن نشان‌شده در نسخهٔ فعلی جزوه پیدا نشد", status: 400 });
  });

  test("valid create pins a 14-day deadline and notifies the author", async () => {
    pamphletFindUnique.mockResolvedValue({ authorId: "author-1", title: "جزوه" });
    (db.pamphletVersion.findFirst as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "v1",
      versionNumber: 1,
      content: "این متن نشان‌شده است و ادامه دارد",
    });
    const before = Date.now();
    const s = await createEditSuggestion({
      pamphletId: "p1",
      userId: "u2",
      selectedText: "متن نشان‌شده",
      suggestedText: "جانشین تازه",
    });
    const days = (s.deadlineAt.getTime() - before) / (24 * 3600 * 1000);
    expect(days).toBeGreaterThan(13.99);
    expect(days).toBeLessThanOrEqual(14.01);
    expect(notifyMock).toHaveBeenCalledWith(
      expect.objectContaining({ type: "EDIT_SUGGESTION_RECEIVED", userId: "author-1" })
    );
  });

  test("rate limit propagates to the route's 429", async () => {
    const { RateLimitError } = await import("@/lib/server/rate-limit");
    rateLimitMock.mockRejectedValue(new RateLimitError(3600, "محدود"));
    pamphletFindUnique.mockResolvedValue({ authorId: "author-1", title: "جزوه" });
    await expect(
      createEditSuggestion({
        pamphletId: "p1",
        userId: "u2",
        selectedText: "متن نشان‌شده",
        suggestedText: "جانشین",
      })
    ).rejects.toBeInstanceOf(RateLimitError);
    expect(canReadMock).not.toHaveBeenCalled();
  });
});

// ---------- lazy sweep ----------

describe("sweepEditSuggestions — 14-day deadline (ADR-0028 §۴)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    notifyMock.mockResolvedValue(undefined);
    bookmarkersMock.mockResolvedValue(undefined);
    suggestionUpdateMany.mockResolvedValue({ count: 1 });
    (db.pamphletVersion.findFirst as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "v5",
      versionNumber: 5,
      content: "این متن نشان‌شده است",
      format: "markdown",
    });
    (db.pamphletVersion.aggregate as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      _max: { versionNumber: 5 },
    });
    (db.pamphletVersion.create as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      versionNumber: 6,
    });
    (db.contribution.upsert as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({});
    (db.pamphlet.update as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({});
    (db.pamphletEditSuggestion.update as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({});
    // $transaction runs the callback with the same mocked delegates as tx
    transactionMock.mockImplementation((cb: (t: unknown) => Promise<unknown>) => cb(tx));
  });

  test("no community support → EXPIRED, nothing is written, suggester notified", async () => {
    suggestionFindMany.mockResolvedValue([
      {
        id: "s1",
        createdById: "suggester-1",
        selectedText: "متن نشان‌شده",
        suggestedText: "جانشین",
        endorseCount: 0,
        opposeCount: 0,
        pamphlet: { authorId: "author-1", title: "جزوه" },
        createdBy: { fullName: "پیشنهاددهنده" },
      },
    ]);
    await sweepEditSuggestions("p1", new Date("2026-12-28T12:00:00Z"));
    expect(suggestionUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "s1", status: "OPEN" },
        data: expect.objectContaining({ status: "EXPIRED" }),
      })
    );
    expect(db.pamphletVersion.create).not.toHaveBeenCalled();
    expect(notifyMock).toHaveBeenCalledWith(
      expect.objectContaining({ type: "EDIT_SUGGESTION_EXPIRED", userId: "suggester-1" })
    );
  });

  test("with majority support → auto-applied as an approved version labelled «خودکار»", async () => {
    suggestionFindMany.mockResolvedValue([
      {
        id: "s1",
        createdById: "suggester-1",
        selectedText: "متن نشان‌شده",
        suggestedText: "جانشین تازه",
        endorseCount: 3,
        opposeCount: 0,
        pamphlet: { authorId: "author-1", title: "جزوه" },
        createdBy: { fullName: "پیشنهاددهنده" },
      },
    ]);
    await sweepEditSuggestions("p1", new Date("2026-12-28T12:00:00Z"));
    // claim is the CAS: only an OPEN row moves
    expect(suggestionUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "s1", status: "OPEN" },
        data: expect.objectContaining({ status: "ACCEPTED", autoApplied: true }),
      })
    );
    expect(db.pamphletVersion.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        versionNumber: 6,
        content: "این جانشین تازه است",
        // ADR-0018: the content owner approves even the auto-applied version
        approvedById: "author-1",
        approvedAt: expect.any(Date),
        createdById: "suggester-1",
        changeSummary: expect.stringContaining("خودکار"),
      }),
    });
    expect(db.contribution.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { pamphletId_userId: { pamphletId: "p1", userId: "suggester-1" } },
      })
    );
    expect(bookmarkersMock).toHaveBeenCalledWith(
      expect.objectContaining({ versionNumber: 6 })
    );
    expect(notifyMock).toHaveBeenCalledWith(
      expect.objectContaining({ type: "EDIT_SUGGESTION_AUTO_APPLIED", userId: "suggester-1" })
    );
    expect(notifyMock).toHaveBeenCalledWith(
      expect.objectContaining({ type: "EDIT_SUGGESTION_AUTO_APPLIED", userId: "author-1" })
    );
  });

  test("anchor vanished meanwhile → the auto-apply downgrades to EXPIRED, no version", async () => {
    (db.pamphletVersion.findFirst as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "v6",
      versionNumber: 6,
      content: "محتوای بدون لنگر",
      format: "markdown",
    });
    suggestionFindMany.mockResolvedValue([
      {
        id: "s1",
        createdById: "suggester-1",
        selectedText: "متن نشان‌شده",
        suggestedText: "جانشین",
        endorseCount: 4,
        opposeCount: 0,
        pamphlet: { authorId: "author-1", title: "جزوه" },
        createdBy: { fullName: "پیشنهاددهنده" },
      },
    ]);
    await sweepEditSuggestions("p1");
    expect(db.pamphletVersion.create).not.toHaveBeenCalled();
    expect(suggestionUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "s1", status: "ACCEPTED", appliedVersionId: null },
        data: expect.objectContaining({ status: "EXPIRED", autoApplied: false }),
      })
    );
  });

  test("a concurrently-decided suggestion (claim lost) is skipped silently", async () => {
    suggestionUpdateMany.mockResolvedValue({ count: 0 });
    suggestionFindMany.mockResolvedValue([
      {
        id: "s1",
        createdById: "suggester-1",
        selectedText: "متن نشان‌شده",
        suggestedText: "جانشین",
        endorseCount: 3,
        opposeCount: 0,
        pamphlet: { authorId: "author-1", title: "جزوه" },
        createdBy: { fullName: "پیشنهاددهنده" },
      },
    ]);
    await sweepEditSuggestions("p1");
    expect(db.pamphletVersion.create).not.toHaveBeenCalled();
    expect(notifyMock).not.toHaveBeenCalled();
  });

  test("a sweep failure never breaks the reader's page", async () => {
    suggestionFindMany.mockRejectedValue(new Error("db down"));
    await expect(sweepEditSuggestions("p1")).resolves.toBeUndefined();
  });
});

// the error type must stay API-shaped
test("EditSuggestionError carries a status", () => {
  expect(new EditSuggestionError("x", 409)).toMatchObject({ message: "x", status: 409 });
});
