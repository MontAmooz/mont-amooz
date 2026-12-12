// Unit tests — session cookie options (src/lib/server/auth.ts)
// sessionCookieOptions is pure: env-driven `secure`, fixed flags, maxAge passthrough.
// AUTH_SECRET is provided by vitest.config.ts env (the module throws without it).
import { afterEach, describe, expect, test } from "vitest";
import { sessionCookieOptions } from "@/lib/server/auth";

const original = process.env.COOKIE_SECURE;

afterEach(() => {
  if (original === undefined) delete process.env.COOKIE_SECURE;
  else process.env.COOKIE_SECURE = original;
});

describe("sessionCookieOptions", () => {
  test("defaults: secure=false over HTTP with the shared flag set", () => {
    delete process.env.COOKIE_SECURE;
    expect(sessionCookieOptions(3600)).toEqual({
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      path: "/",
      maxAge: 3600,
    });
  });

  test("COOKIE_SECURE=true → secure=true", () => {
    process.env.COOKIE_SECURE = "true";
    expect(sessionCookieOptions(3600).secure).toBe(true);
  });

  test('only the exact value "true" enables secure', () => {
    for (const v of ["false", "TRUE", "1", "yes", ""]) {
      process.env.COOKIE_SECURE = v;
      expect(sessionCookieOptions(60).secure).toBe(false);
    }
  });

  test("clear-cookie options keep identical flags with maxAge=0", () => {
    process.env.COOKIE_SECURE = "true";
    const set = sessionCookieOptions(86400);
    expect(sessionCookieOptions(0)).toEqual({ ...set, maxAge: 0 });
  });
});
