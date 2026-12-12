// Unit tests — GET /api/v1/health (src/app/api/v1/health/route.ts)
// The DB is mocked, so these cover the failure paths the integration suite
// cannot trigger cheaply (throw and hang), plus the no-store header.
import { describe, test, expect, vi, afterEach } from "vitest";
import { db } from "@/lib/db";
import { GET } from "@/app/api/v1/health/route";

vi.mock("@/lib/db", () => ({ db: { $queryRaw: vi.fn() } }));

const queryRaw = db.$queryRaw as unknown as ReturnType<typeof vi.fn>;

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  queryRaw.mockReset();
});

describe("GET /api/v1/health", () => {
  test("DB rejection → 503 with the generic body and no error text", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    queryRaw.mockRejectedValueOnce(new Error("SQLITE_CANTOPEN: /secret/path.db"));
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, db: "down" });
  });

  test("DB never settles → 503 after the 2s timeout and the timer is cleared", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.useFakeTimers();
    queryRaw.mockReturnValueOnce(new Promise(() => {}));
    const pending = GET();
    await vi.advanceTimersByTimeAsync(2000);
    const res = await pending;
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, db: "down" });
    expect(vi.getTimerCount()).toBe(0);
  });

  test("DB up → 200 with no-store cache header", async () => {
    queryRaw.mockResolvedValueOnce([{ 1: 1 }]);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect((await res.json()).db).toBe("up");
  });
});
