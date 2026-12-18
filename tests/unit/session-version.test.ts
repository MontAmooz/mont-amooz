// Unit tests — session token version (sessionVersion, P56/F4 follow-up).
// createSessionToken/parseSessionToken are pure HMAC (no Next request context).
import { describe, test, expect } from "vitest";
import { createSessionToken, parseSessionToken } from "@/lib/server/auth";

describe("session token version", () => {
  test("token created with version 3 parses back uid + v=3", () => {
    const token = createSessionToken("u1", 60_000, 3);
    const info = parseSessionToken(token);
    expect(info).not.toBeNull();
    expect(info!.uid).toBe("u1");
    expect(info!.v).toBe(3);
  });

  test("token created without version defaults to v=0", () => {
    const token = createSessionToken("u1");
    const info = parseSessionToken(token);
    expect(info!.v).toBe(0);
  });

  test("tampered signature → null", () => {
    const token = createSessionToken("u1");
    const [body] = token.split(".");
    expect(parseSessionToken(`${body}.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`)).toBeNull();
  });

  test("malformed → null", () => {
    expect(parseSessionToken("garbage")).toBeNull();
    expect(parseSessionToken(undefined)).toBeNull();
  });
});
