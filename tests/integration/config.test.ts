// Integration tests — public client flags (P92.9): GET /api/v1/config
import { describe, test, expect } from "vitest";
import fs from "node:fs";
import { api } from "../helpers/server";

const baseUrl = () => fs.readFileSync("/tmp/oeg-test-url.txt", "utf8").trim();

describe("Config — GET /api/v1/config", () => {
  test("anonymous request returns the demo-credentials flag (off unless DEMO_CREDENTIALS=1)", async () => {
    const r = await api<{ demoCredentials: boolean }>(baseUrl(), "/api/v1/config");
    expect(r.status).toBe(200);
    expect(r.data.demoCredentials).toBe(process.env.DEMO_CREDENTIALS === "1");
  });
});
