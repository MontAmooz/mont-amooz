// مُنت‌آموز — password hashing (scrypt), pure Node crypto, no Next.js imports.
// Kept separate from auth.ts so scripts (prisma/seed.ts) can import it in a
// standalone runtime where `next/headers` does not exist.
import crypto from "node:crypto";

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
}

// P56 (auth review): a valid hash of a random throwaway value, computed once,
// so a login for a non-existent account costs the same scrypt work as a real
// one (no timing oracle for account existence).
let dummyHash: string | null = null;
export function timingDummyHash(): string {
  if (!dummyHash) dummyHash = hashPassword(crypto.randomBytes(16).toString("hex"));
  return dummyHash;
}
