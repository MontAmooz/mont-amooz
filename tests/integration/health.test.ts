// Integration tests — readiness endpoint (P26): GET /api/v1/health
import { describe, test, expect } from "vitest";
import fs from "node:fs";
import { api } from "../helpers/server";
import pkg from "../../package.json";

const baseUrl = () => fs.readFileSync("/tmp/oeg-test-url.txt", "utf8").trim();

describe("Health — GET /api/v1/health", () => {
  test("anonymous request returns 200 with ok/db/version/uptimeSec", async () => {
    const r = await api<{ ok: boolean; db: string; version: string; uptimeSec: number }>(
      baseUrl(),
      "/api/v1/health"
    );
    expect(r.status).toBe(200);
    expect(r.data.ok).toBe(true);
    expect(r.data.db).toBe("up");
    expect(r.data.version).toBe(pkg.version);
    expect(Number.isInteger(r.data.uptimeSec)).toBe(true);
    expect(r.data.uptimeSec).toBeGreaterThanOrEqual(0);
  });
});
