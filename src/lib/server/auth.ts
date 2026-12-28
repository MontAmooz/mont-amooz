// مُنت‌آموز — server-side auth (scrypt hashing + HMAC-signed session token)
// Only import from API routes (server context).
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { SESSION_COOKIE, SESSION_MAX_AGE } from "@/lib/constants";

const SECRET = (() => {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 16) {
    throw new Error(
      "AUTH_SECRET is required (>=16 chars). Generate via: openssl rand -hex 32. " +
      "See .env.example for setup."
    );
  }
  return s;
})();

// ---------- password hashing (scrypt) ----------
// Implementation lives in password.ts (pure, no next/headers) so scripts can
// use it in the standalone runtime; re-exported here for existing importers.
export { hashPassword, verifyPassword, timingDummyHash } from "@/lib/server/password";

// ---------- session token (HMAC-SHA256, JWT-like) ----------

function b64url(buf: Buffer | string): string {
  return Buffer.from(buf).toString("base64url");
}

function sign(data: string): string {
  return crypto.createHmac("sha256", SECRET).update(data).digest("base64url");
}

export function createSessionToken(
  userId: string,
  ttlMs: number = SESSION_MAX_AGE * 1000,
  version: number = 0
): string {
  const payload = b64url(
    JSON.stringify({ uid: userId, v: version, iat: Date.now(), exp: Date.now() + ttlMs })
  );
  return `${payload}.${sign(payload)}`;
}

export interface SessionTokenInfo {
  uid: string;
  /** sessionVersion the token was issued with. */
  v: number;
}

export function parseSessionToken(token: string | undefined | null): SessionTokenInfo | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = sign(payload);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf-8"));
    if (typeof data.uid !== "string" || typeof data.exp !== "number") return null;
    // Tokens issued before the sessionVersion field existed carry no `v`:
    // treat them as version 0 so they stay valid until the first bump.
    const v = typeof data.v === "number" ? data.v : 0;
    if (Date.now() > data.exp) return null;
    return { uid: data.uid, v };
  } catch {
    return null;
  }
}

// ---------- cookie helpers ----------

/**
 * Session cookie options, shared by set and clear so the flags never diverge.
 * `secure` is environment-driven: COOKIE_SECURE=true behind HTTPS, false for
 * local HTTP dev and Playwright e2e (see docs/DEPLOYMENT.md § "Cookie `secure` flag").
 */
export function sessionCookieOptions(maxAgeSec: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.COOKIE_SECURE === "true",
    path: "/",
    maxAge: maxAgeSec,
  };
}

export async function setSessionCookie(
  userId: string,
  maxAgeSec: number = SESSION_MAX_AGE
): Promise<void> {
  const store = await cookies();
  // Stamp the token with the user's current sessionVersion (F4 follow-up).
  const u = await db.user.findUnique({
    where: { id: userId },
    select: { sessionVersion: true },
  });
  const version = u?.sessionVersion ?? 0;
  store.set(SESSION_COOKIE, createSessionToken(userId, maxAgeSec * 1000, version), sessionCookieOptions(maxAgeSec));
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, "", sessionCookieOptions(0));
}

/** Returns the logged-in user row, or null. */
export async function getCurrentUser() {
  const store = await cookies();
  const session = parseSessionToken(store.get(SESSION_COOKIE)?.value);
  if (!session) return null;
  const user = await db.user.findUnique({
    where: { id: session.uid },
    select: {
      id: true, email: true, fullName: true, title: true, bio: true,
      expertise: true, role: true, isAdmin: true, suspendedAt: true,
      sessionVersion: true,
      createdAt: true, updatedAt: true,
    },
  });
  // P20 — a suspended user's existing session dies on its next request
  // (HMAC tokens have no revocation list; the check lives on the user row).
  if (!user || user.suspendedAt) return null;
  // F4 follow-up — if the user row's sessionVersion moved on (password/role
  // change or deactivation), every session issued before the bump is dead.
  if (user.sessionVersion !== session.v) return null;
  return user;
}

/** Public user shape (no email). */
export function toPublicUser(u: {
  id: string; fullName: string; title?: string | null; bio?: string | null;
  expertise?: string | null; role: string; isAdmin?: boolean; createdAt: Date;
  feedbackCount?: number;
}) {
  return {
    id: u.id,
    fullName: u.fullName,
    title: u.title,
    bio: u.bio,
    expertise: u.expertise,
    role: u.role,
    isAdmin: u.isAdmin ?? false,
    // ADR-0026 — drives the «بازخوردگزار فعال» title (25+ valid feedbacks)
    feedbackCount: u.feedbackCount ?? 0,
    createdAt: u.createdAt.toISOString(),
  };
}

// ---------- Phase 2 — classroom room tickets (HMAC, same SECRET as sessions) ----------

export type RoomRole = "teacher" | "student";

export interface RoomTicketPayload {
  uid: string; // user id
  sid: string; // session id
  role: RoomRole;
  name: string; // display name
  exp: number; // epoch ms
}

/** 6 hours in ms — validity window of a room ticket. */
export const ROOM_TICKET_MAX_AGE_MS = 6 * 60 * 60 * 1000;

/** Sign a classroom room ticket: base64url(payload) + "." + base64url(HMAC-SHA256). */
export function signTicket(payload: RoomTicketPayload): string {
  const body = b64url(JSON.stringify(payload));
  return `${body}.${sign(body)}`;
}

/**
 * Verify a classroom room ticket (signature + expiry + shape).
 * The socket mini-service reimplements this logic locally (no imports from src/).
 */
export function verifyTicket(ticket: string | undefined | null): RoomTicketPayload | null {
  if (!ticket) return null;
  const [payload, sig] = ticket.split(".");
  if (!payload || !sig) return null;
  const expected = sign(payload);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf-8"));
    if (typeof data.uid !== "string" || typeof data.sid !== "string") return null;
    if (data.role !== "teacher" && data.role !== "student") return null;
    if (typeof data.name !== "string" || typeof data.name.length === "undefined") return null;
    if (typeof data.exp !== "number" || Date.now() > data.exp) return null;
    return data as RoomTicketPayload;
  } catch {
    return null;
  }
}
