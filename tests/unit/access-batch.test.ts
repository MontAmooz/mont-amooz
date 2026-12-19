// Unit tests — src/lib/server/access.ts (PL-05/PL-11/PL-12 access rule).
// The DB is mocked so we can pin (a) the decision for every rule branch and
// (b) the query profile: the batch form must issue a bounded number of queries
// regardless of how many pamphlets the caller asks about (the N+1 regression
// this replaces ran the full rule once per row).
import { describe, test, expect, vi, beforeEach } from "vitest";
import { canReadPamphlet, canReadPamphlets } from "@/lib/server/access";
import { db } from "@/lib/db";

vi.mock("@/lib/db", () => ({
  db: {
    pamphlet: { findMany: vi.fn(), findUnique: vi.fn() },
    user: { findUnique: vi.fn() },
    courseEnrollment: { findMany: vi.fn(), findFirst: vi.fn() },
    classSession: { findMany: vi.fn(), findFirst: vi.fn() },
  },
}));

const findMany = db.pamphlet.findMany as unknown as ReturnType<typeof vi.fn>;
const findUnique = db.pamphlet.findUnique as unknown as ReturnType<typeof vi.fn>;
const userFindUnique = db.user.findUnique as unknown as ReturnType<typeof vi.fn>;
const enrollmentFindMany = db.courseEnrollment.findMany as unknown as ReturnType<typeof vi.fn>;
const sessionFindMany = db.classSession.findMany as unknown as ReturnType<typeof vi.fn>;

const HIDDEN_AT = new Date("2026-01-01T00:00:00Z");
const STUDENT = "user-student";
const AUTHOR = "user-author";
const ADMIN = "user-admin";

const FIXTURES = {
  public: { id: "p-public", authorId: AUTHOR, hiddenAt: null, courseLinks: [], sessionLinks: [] },
  hidden: { id: "p-hidden", authorId: AUTHOR, hiddenAt: HIDDEN_AT, courseLinks: [], sessionLinks: [] },
  freeCourse: {
    id: "p-free",
    authorId: AUTHOR,
    hiddenAt: null,
    courseLinks: [{ courseId: "c-free", course: { price: 0 } }],
    sessionLinks: [],
  },
  paidCourse: {
    id: "p-paid",
    authorId: AUTHOR,
    hiddenAt: null,
    courseLinks: [{ courseId: "c-paid", course: { price: 500 } }],
    sessionLinks: [],
  },
  session: { id: "p-session", authorId: AUTHOR, hiddenAt: null, courseLinks: [], sessionLinks: [{ sessionId: "s-1" }] },
  paidAndSession: {
    id: "p-both",
    authorId: AUTHOR,
    hiddenAt: null,
    courseLinks: [{ courseId: "c-paid", course: { price: 500 } }],
    sessionLinks: [{ sessionId: "s-1" }],
  },
} as const;

const ALL_ROWS = Object.values(FIXTURES);
const rowById = new Map<string, (typeof ALL_ROWS)[number]>(ALL_ROWS.map((r) => [r.id, r]));

type Opts = { isAdmin?: boolean; enrolled?: boolean; participant?: boolean };

function mockDb(opts: Opts = {}) {
  findMany.mockImplementation(async ({ where }: { where: { id: { in: string[] } } }) =>
    where.id.in.map((id) => rowById.get(id)).filter(Boolean)
  );
  userFindUnique.mockResolvedValue({ isAdmin: opts.isAdmin ?? false });
  enrollmentFindMany.mockResolvedValue(opts.enrolled ? [{ courseId: "c-paid" }] : []);
  sessionFindMany.mockResolvedValue(opts.participant ? [{ id: "s-1" }] : []);
}

function resetMocks() {
  findMany.mockReset();
  findUnique.mockReset();
  userFindUnique.mockReset();
  enrollmentFindMany.mockReset();
  sessionFindMany.mockReset();
}

beforeEach(resetMocks);

describe("canReadPamphlets — decision per rule branch", () => {
  test("student without entitlements: every denial reason lands on the right pamphlet", async () => {
    mockDb();
    const decisions = await canReadPamphlets(STUDENT, [
      "p-public", "p-hidden", "p-free", "p-paid", "p-session", "p-both", "p-missing",
    ]);

    expect(decisions.get("p-public")).toEqual({ canRead: true });
    expect(decisions.get("p-hidden")).toEqual({ canRead: false, reason: "NOT_FOUND" });
    expect(decisions.get("p-free")).toEqual({ canRead: true }); // free course stays open
    expect(decisions.get("p-paid")).toEqual({ canRead: false, reason: "COURSE_REQUIRED" });
    expect(decisions.get("p-session")).toEqual({ canRead: false, reason: "SESSION_REQUIRED" });
    expect(decisions.get("p-both")).toEqual({ canRead: false, reason: "COURSE_REQUIRED" });
    expect(decisions.get("p-missing")).toEqual({ canRead: false, reason: "NOT_FOUND" });
  });

  test("author and admin read their/hidden pamphlets; strangers do not", async () => {
    mockDb({ isAdmin: false });
    const asAuthor = await canReadPamphlets(AUTHOR, ["p-hidden", "p-paid"]);
    expect(asAuthor.get("p-hidden")).toEqual({ canRead: true }); // own pamphlet
    expect(asAuthor.get("p-paid")).toEqual({ canRead: true }); // author bypass

    mockDb({ isAdmin: true });
    const asAdmin = await canReadPamphlets(ADMIN, ["p-hidden", "p-paid", "p-session"]);
    expect(asAdmin.get("p-hidden")).toEqual({ canRead: true });
    expect(asAdmin.get("p-paid")).toEqual({ canRead: true });
    expect(asAdmin.get("p-session")).toEqual({ canRead: true });
  });

  test("enrollment and participation unlock exactly their own branch", async () => {
    mockDb({ enrolled: true, participant: true });
    const decisions = await canReadPamphlets(STUDENT, ["p-paid", "p-session", "p-both"]);
    expect(decisions.get("p-paid")).toEqual({ canRead: true });
    expect(decisions.get("p-session")).toEqual({ canRead: true });
    expect(decisions.get("p-both")).toEqual({ canRead: true }); // both gates satisfied
  });

  test("an anonymous visitor gets the public rule and no user lookup", async () => {
    mockDb();
    const decisions = await canReadPamphlets(null, ["p-public", "p-hidden", "p-paid", "p-session"]);
    expect(decisions.get("p-public")).toEqual({ canRead: true });
    expect(decisions.get("p-hidden")).toEqual({ canRead: false, reason: "NOT_FOUND" });
    expect(decisions.get("p-paid")).toEqual({ canRead: false, reason: "COURSE_REQUIRED" });
    expect(decisions.get("p-session")).toEqual({ canRead: false, reason: "SESSION_REQUIRED" });
    expect(userFindUnique).not.toHaveBeenCalled();
  });

  test("an empty id list touches no query at all", async () => {
    const decisions = await canReadPamphlets(STUDENT, []);
    expect(decisions.size).toBe(0);
    expect(findMany).not.toHaveBeenCalled();
    expect(userFindUnique).not.toHaveBeenCalled();
  });
});

describe("canReadPamphlets — bounded query profile (N+1 guard)", () => {
  test("1000 pamphlets resolve in a handful of queries, never one per row", async () => {
    mockDb({ enrolled: true, participant: true });
    // 1000 distinct ids (7 real + 993 missing) → forces two 500-id chunks.
    const ids = [
      ...ALL_ROWS.map((r) => r.id),
      ...Array.from({ length: 1000 - ALL_ROWS.length }, (_, i) => `missing-${i}`),
    ];

    const decisions = await canReadPamphlets(STUDENT, ids);
    expect(decisions.size).toBe(1000);
    expect(decisions.get("p-paid")).toEqual({ canRead: true });

    // 2 chunks (500-row SQLite param cap) + user + enrollments + sessions.
    expect(findMany).toHaveBeenCalledTimes(2);
    expect(userFindUnique).toHaveBeenCalledTimes(1);
    expect(enrollmentFindMany).toHaveBeenCalledTimes(1);
    expect(sessionFindMany).toHaveBeenCalledTimes(1);
    // The per-row query style this replaced must stay gone.
    expect(findUnique).not.toHaveBeenCalled();
  });

  test("no enrollment/session lookups when no pamphlet needs them", async () => {
    mockDb();
    await canReadPamphlets(STUDENT, ["p-public", "p-hidden", "p-missing"]);
    expect(enrollmentFindMany).not.toHaveBeenCalled();
    expect(sessionFindMany).not.toHaveBeenCalled();
  });
});

describe("canReadPamphlet — single-entry wrapper stays equivalent", () => {
  test("matches the batch decision for every fixture row and caller", async () => {
    const callers = [null, STUDENT, AUTHOR, ADMIN];
    for (const caller of callers) {
      for (const row of ALL_ROWS) {
        mockDb({ isAdmin: caller === ADMIN, enrolled: caller === STUDENT, participant: caller === STUDENT });
        const single = await canReadPamphlet(caller, row.id);
        mockDb({ isAdmin: caller === ADMIN, enrolled: caller === STUDENT, participant: caller === STUDENT });
        const batch = (await canReadPamphlets(caller, [row.id])).get(row.id);
        expect(single, `${caller} × ${row.id}`).toEqual(batch);
      }
    }
  });

  test("an unknown id answers NOT_FOUND without touching the user table", async () => {
    mockDb();
    const result = await canReadPamphlet(STUDENT, "p-missing");
    expect(result).toEqual({ canRead: false, reason: "NOT_FOUND" });
    expect(userFindUnique).not.toHaveBeenCalled();
  });
});
