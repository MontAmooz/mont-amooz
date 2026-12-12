// Unit tests — structured JSON logger (src/lib/server/logger.ts)
import { describe, test, expect, vi, afterEach } from "vitest";
import { logger } from "@/lib/server/logger";

afterEach(() => vi.restoreAllMocks());

function lineOf(spy: ReturnType<typeof vi.spyOn>): string {
  return String(spy.mock.calls[0][0]);
}

describe("logger", () => {
  test("redacts sensitive keys at any nesting depth", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    logger.info("test.event", {
      user: { password: "p1", token: "t1" },
      headers: { authorization: "a1", cookie: "c1" },
    });
    expect(log).toHaveBeenCalledTimes(1);
    const line = lineOf(log);
    expect(line.match(/\[redacted\]/g)).toHaveLength(4);
    for (const secret of ["p1", "t1", "a1", "c1"]) {
      expect(line).not.toContain(secret);
    }
    expect(JSON.parse(line)).toMatchObject({ level: "info", event: "test.event" });
  });

  test("non-sensitive nested fields pass through unchanged", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    logger.info("test.event", { user: { id: "u1", profile: { grade: "دهم" } } });
    const parsed = JSON.parse(lineOf(log));
    expect(parsed.user).toEqual({ id: "u1", profile: { grade: "دهم" } });
  });

  test("cyclic fields do not throw (depth cap)", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const cyclic: Record<string, unknown> = { name: "loop" };
    cyclic.self = cyclic;
    expect(() => logger.error("test.cycle", { cyclic })).not.toThrow();
    const line = lineOf(error);
    expect(line).toContain("[truncated]");
    expect(() => JSON.parse(line)).not.toThrow();
  });
});
