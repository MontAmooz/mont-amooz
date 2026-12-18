// Integration tests — PL-11/PL-12: course and session pamphlets feed the
// library and canReadPamphlet gates reading (paid course → enrollment,
// session material → participants only).
import { describe, test, expect } from "vitest";
import fs from "node:fs";
import {
  api,
  createCourse,
  createPamphlet,
  createSlots,
  ensureWalletBalance,
  registerUser,
} from "../helpers/server";

const baseUrl = () => fs.readFileSync("/tmp/oeg-test-url.txt", "utf8").trim();
const inMinutes = (m: number) => new Date(Date.now() + m * 60_000).toISOString();
let slotOffset = 1440;
const nextOffset = () => (slotOffset += 720);

interface LibraryList {
  items: Array<{ pamphletId: string; source: string }>;
}

describe("Course pamphlets (PL-11)", () => {
  test("a paid course pamphlet needs enrollment and enters the library on purchase", async () => {
    const teacher = await registerUser(baseUrl());
    const student = await registerUser(baseUrl());
    const course = await createCourse(baseUrl(), teacher.cookie, { price: 100000 });
    const pamphletId = await createPamphlet(baseUrl(), teacher.cookie);

    const attach = await api(baseUrl(), `/api/v1/courses/${course.id}/pamphlets`, {
      method: "POST",
      cookie: teacher.cookie,
      json: { pamphletId },
    });
    expect(attach.status).toBe(201);

    // Not enrolled: the detail answers the shared 404.
    expect((await api(baseUrl(), `/api/v1/pamphlets/${pamphletId}`)).status).toBe(404);

    await ensureWalletBalance(baseUrl(), student.cookie, 100000);
    const buy = await api(baseUrl(), `/api/v1/courses/${course.id}/purchase`, {
      method: "POST",
      cookie: student.cookie,
    });
    expect(buy.status).toBe(201);

    expect((await api(baseUrl(), `/api/v1/pamphlets/${pamphletId}`, { cookie: student.cookie })).status).toBe(200);
    const library = await api<LibraryList>(baseUrl(), "/api/v1/library", { cookie: student.cookie });
    expect(library.data.items.find((item) => item.pamphletId === pamphletId)?.source).toBe("COURSE");

    // Detaching removes the auto-added entries.
    expect(
      (await api(baseUrl(), `/api/v1/courses/${course.id}/pamphlets/${pamphletId}`, { method: "DELETE", cookie: teacher.cookie })).status
    ).toBe(200);
    const after = await api<LibraryList>(baseUrl(), "/api/v1/library", { cookie: student.cookie });
    expect(after.data.items.find((item) => item.pamphletId === pamphletId)).toBeUndefined();
    // Cold-compile of course + purchase + wallet + library routes exceeds the
    // default 30s on the first contact; later runs are fast.
  }, 90000);

  test("a free course keeps its pamphlets public", async () => {
    const teacher = await registerUser(baseUrl());
    const course = await createCourse(baseUrl(), teacher.cookie, { price: 0 });
    const pamphletId = await createPamphlet(baseUrl(), teacher.cookie);
    await api(baseUrl(), `/api/v1/courses/${course.id}/pamphlets`, {
      method: "POST",
      cookie: teacher.cookie,
      json: { pamphletId },
    });
    expect((await api(baseUrl(), `/api/v1/pamphlets/${pamphletId}`)).status).toBe(200);
  });

  test("only the course teacher (or admin) can attach pamphlets", async () => {
    const teacher = await registerUser(baseUrl());
    const other = await registerUser(baseUrl());
    const course = await createCourse(baseUrl(), teacher.cookie);
    const pamphletId = await createPamphlet(baseUrl(), teacher.cookie);
    const r = await api(baseUrl(), `/api/v1/courses/${course.id}/pamphlets`, {
      method: "POST",
      cookie: other.cookie,
      json: { pamphletId },
    });
    expect(r.status).toBe(403);
  });
});

describe("Session pamphlets (PL-12)", () => {
  test("session materials are readable only by the session participants", async () => {
    const teacher = await registerUser(baseUrl());
    const student = await registerUser(baseUrl());
    const outsider = await registerUser(baseUrl());
    const price = 100000;
    await ensureWalletBalance(baseUrl(), student.cookie, price);
    const [slotId] = await createSlots(baseUrl(), teacher.cookie, [{ startAt: inMinutes(nextOffset()), price }]);
    const booked = await api<{ id: string }>(baseUrl(), "/api/v1/sessions", {
      method: "POST",
      cookie: student.cookie,
      json: { slotId },
    });
    expect(booked.status).toBe(201);
    const pamphletId = await createPamphlet(baseUrl(), teacher.cookie);

    const attach = await api(baseUrl(), `/api/v1/sessions/${booked.data.id}/pamphlets`, {
      method: "POST",
      cookie: teacher.cookie,
      json: { pamphletId },
    });
    expect(attach.status).toBe(201);

    // Participants read it; everyone else gets the shared 404.
    expect((await api(baseUrl(), `/api/v1/pamphlets/${pamphletId}`, { cookie: student.cookie })).status).toBe(200);
    expect((await api(baseUrl(), `/api/v1/pamphlets/${pamphletId}`, { cookie: teacher.cookie })).status).toBe(200);
    expect((await api(baseUrl(), `/api/v1/pamphlets/${pamphletId}`, { cookie: outsider.cookie })).status).toBe(404);
    expect((await api(baseUrl(), `/api/v1/pamphlets/${pamphletId}`)).status).toBe(404);

    const library = await api<LibraryList>(baseUrl(), "/api/v1/library", { cookie: student.cookie });
    expect(library.data.items.find((item) => item.pamphletId === pamphletId)?.source).toBe("SESSION");

    // Outsiders cannot even list the materials.
    expect((await api(baseUrl(), `/api/v1/sessions/${booked.data.id}/pamphlets`, { cookie: outsider.cookie })).status).toBe(403);

    expect(
      (await api(baseUrl(), `/api/v1/sessions/${booked.data.id}/pamphlets/${pamphletId}`, { method: "DELETE", cookie: teacher.cookie })).status
    ).toBe(200);
    const after = await api<LibraryList>(baseUrl(), "/api/v1/library", { cookie: student.cookie });
    expect(after.data.items.find((item) => item.pamphletId === pamphletId)).toBeUndefined();
  });
});
