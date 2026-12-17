// P52 — edge flood guard in front of /api/v1/*.
//
// Runs for every API request in the Next.js proxy layer (Next 16's name for
// middleware). The counter is in process memory: per-instance, single-server
// by design (docs/DEPLOYMENT.md §2). Stricter per-feature limits stay in
// src/lib/server/rate-limit.ts; this only stops trivial floods.
import { NextResponse, type NextRequest } from "next/server";
import { clientKey, takeRequest } from "@/lib/server/edge-rate-limit";
import { isAllowedOrigin } from "@/lib/server/request-origin";

const buckets = new Map<string, { count: number; resetAt: number }>();

export function proxy(request: NextRequest): NextResponse {
  // Readiness probes must never be throttled (Docker/Caddy health checks).
  if (request.nextUrl.pathname === "/api/v1/health") return NextResponse.next();

  if (!isAllowedOrigin(request.method, request.headers.get("origin"), request.headers.get("host"))) {
    return NextResponse.json({ error: "منبع درخواست معتبر نیست" }, { status: 403 });
  }

  const decision = takeRequest(clientKey(request.headers), Date.now(), buckets);
  if (!decision.allowed) {
    return NextResponse.json(
      { error: "تعداد درخواست‌ها بیش از حد مجاز است؛ کمی بعد دوباره تلاش کنید" },
      { status: 429, headers: { "Retry-After": String(decision.retryAfterSec) } }
    );
  }
  return NextResponse.next();
}

export const config = { matcher: "/api/:path*" };
