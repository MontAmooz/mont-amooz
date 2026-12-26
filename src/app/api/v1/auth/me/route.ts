// GET /api/v1/auth/me — current session user (ADR-0024: anonymous → 200 { user: null })
import { getCurrentUser, toPublicUser } from "@/lib/server/auth";
import { ok } from "@/lib/server/http";

export async function GET() {
  const user = await getCurrentUser();
  return ok({ user: user ? toPublicUser(user) : null });
}
