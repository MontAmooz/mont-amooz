// Integration tests — sessionVersion invalidation (P56/F4 follow-up).
// Changing password (direct + reset flow) or deactivating a user must kill
// every session issued before the change.
import { describe, test, expect } from "vitest";
import fs from "node:fs";
import { api, registerUser, loginAs, DEMO_USERS } from "../helpers/server";

const baseUrl = () => fs.readFileSync("/tmp/oeg-test-url.txt", "utf8").trim();

const adminCookie = () => loginAs(baseUrl(), DEMO_USERS.founder.email, DEMO_USERS.founder.password);

async function meWith(cookie: string) {
  return api<{ user: unknown }>(baseUrl(), "/api/v1/auth/me", { cookie });
}

describe("sessionVersion — password change (POST /users/me/password)", () => {
  test("old cookie dies after password change; new login works", async () => {
    const email = `pwchange-${Date.now()}@montamooz.ir`;
    const u = await registerUser(baseUrl(), { email, password: "test-password-1234" });
    expect((await meWith(u.cookie)).status).toBe(200);

    const pw = await api(baseUrl(), "/api/v1/users/me/password", {
      method: "POST",
      cookie: u.cookie,
      json: { currentPassword: "test-password-1234", newPassword: "new-password-1234" },
    });
    expect(pw.status).toBe(200);

    // Same (stale) cookie must no longer authenticate (ADR-0024: 200 { user: null }).
    const stale = await meWith(u.cookie);
    expect(stale.status).toBe(200);
    expect(stale.data.user).toBeNull();
    // New password works.
    const login = await api(baseUrl(), "/api/v1/auth/login", {
      method: "POST",
      json: { email, password: "new-password-1234" },
    });
    expect(login.status).toBe(200);
  });
});

describe("sessionVersion — admin-issued reset", () => {
  test("redeeming a reset token kills the previous session", async () => {
    const email = `reset-${Date.now()}@montamooz.ir`;
    const u = await registerUser(baseUrl(), { email, password: "test-password-1234" });
    expect((await meWith(u.cookie)).status).toBe(200);

    const admin = await adminCookie();
    const reset = await api(baseUrl(), `/api/v1/admin/users/${u.user.id}/reset`, {
      method: "POST",
      cookie: admin,
      json: {},
    });
    expect(reset.status).toBe(201);
    const token = (reset.data as { token: string }).token;
    expect(token).toMatch(/^[0-9A-F]{32}$/);

    const confirm = await api(baseUrl(), "/api/v1/auth/reset/confirm", {
      method: "POST",
      json: { token, newPassword: "reset-pass-1234" },
    });
    expect(confirm.status).toBe(200);

    const stale = await meWith(u.cookie);
    expect(stale.status).toBe(200);
    expect(stale.data.user).toBeNull();
    const login = await api(baseUrl(), "/api/v1/auth/login", {
      method: "POST",
      json: { email, password: "reset-pass-1234" },
    });
    expect(login.status).toBe(200);
  });
});

describe("sessionVersion — suspend", () => {
  test("deactivating a user kills their existing session", async () => {
    const email = `suspend-${Date.now()}@montamooz.ir`;
    const u = await registerUser(baseUrl(), { email, password: "test-password-1234" });
    expect((await meWith(u.cookie)).status).toBe(200);

    const admin = await adminCookie();
    const patch = await api(baseUrl(), `/api/v1/admin/users/${u.user.id}/suspend`, {
      method: "PATCH",
      cookie: admin,
      json: { suspended: true },
    });
    expect(patch.status).toBe(200);

    const stale = await meWith(u.cookie);
    expect(stale.status).toBe(200);
    expect(stale.data.user).toBeNull();
    const login = await api(baseUrl(), "/api/v1/auth/login", {
      method: "POST",
      json: { email, password: "test-password-1234" },
    });
    expect(login.status).toBe(403);
  });
});
