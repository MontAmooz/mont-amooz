// GET /api/v1/config — public client flags (P92.9).
// DEMO_CREDENTIALS=1 turns the sample-account hint on the login dialog on;
// the flag is off by default and only test/demo stacks set it.
import { ok } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function GET() {
  return ok({ demoCredentials: process.env.DEMO_CREDENTIALS === "1" });
}
