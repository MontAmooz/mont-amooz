// Integration tests — P95 request-id header on API responses (ephemeral server).
import { describe, expect, test } from "vitest";
import fs from "node:fs";
import { api } from "../helpers/server";

const baseUrl = () => fs.readFileSync("/tmp/oeg-test-url.txt", "utf8").trim();
const REQUEST_ID = /^[A-Za-z0-9._-]{1,64}$/;

function randomIp(): string {
  return `10.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}`;
}

describe("Request id header — P95", () => {
  test("API responses carry a generated x-request-id", async () => {
    const r = await api(baseUrl(), "/api/v1/health");
    expect(r.status).toBe(200);
    const id = r.headers.get("x-request-id");
    expect(id).toBeTruthy();
    expect(id!).toMatch(REQUEST_ID);
  });

  test("a sane incoming x-request-id is echoed; query and secrets do not leak", async () => {
    const r = await api(baseUrl(), "/api/v1/health?email=alice@example.com&token=topsecret", {
      headers: {
        "x-request-id": "trace-abc_123.456",
        "x-forwarded-for": randomIp(),
        Cookie: "ma_session=SECRETCOOKIE",
        Authorization: "Bearer SECRETTOKEN",
      },
    });
    expect(r.status).toBe(200);
    expect(r.headers.get("x-request-id")).toBe("trace-abc_123.456");
    const text = JSON.stringify(r.data);
    expect(text).not.toContain("alice@example.com");
    expect(text).not.toContain("topsecret");
  });

  test("an unsafe incoming id is replaced with a valid generated id", async () => {
    const r = await api(baseUrl(), "/api/v1/config", {
      headers: {
        "x-request-id": "bad id; <script>",
        "x-forwarded-for": randomIp(),
      },
    });
    expect(r.status).toBe(200);
    const id = r.headers.get("x-request-id");
    expect(id).toBeTruthy();
    expect(id).not.toBe("bad id; <script>");
    expect(id!).toMatch(REQUEST_ID);
  });

  test("proxy early 403 rejection still carries the request id", async () => {
    const r = await api(baseUrl(), "/api/v1/config", {
      method: "POST",
      headers: {
        Origin: "https://evil.example",
        "x-request-id": "deny-trace-9",
        "x-forwarded-for": randomIp(),
      },
      json: {},
    });
    expect(r.status).toBe(403);
    expect(r.headers.get("x-request-id")).toBe("deny-trace-9");
  });

  test("unknown API paths and anonymous 401s still carry the request id", async () => {
    const missing = await api(baseUrl(), `/api/v1/no-such-route-${Date.now()}`, {
      headers: { "x-forwarded-for": randomIp() },
    });
    expect(missing.headers.get("x-request-id")).toMatch(REQUEST_ID);

    const unauthorized = await api(baseUrl(), "/api/v1/library", {
      headers: { "x-forwarded-for": randomIp() },
    });
    expect(unauthorized.status).toBe(401);
    expect(unauthorized.headers.get("x-request-id")).toMatch(REQUEST_ID);
  });
});
