// P52 — edge flood guard in front of /api/v1/*; P95 — request-id propagation.
//
// Runs for every API request in the Next.js proxy layer (Next 16's name for
// middleware). The counter is in process memory: per-instance, single-server
// by design (docs/DEPLOYMENT.md §2). Stricter per-feature limits stay in
// src/lib/server/rate-limit.ts; this only stops trivial floods.
//
// Every response — early 403/429 rejections and forwarded requests alike —
// carries x-request-id: a sane incoming id is preserved, anything else is
// replaced with a UUID. The id is also forwarded upstream for route handlers
// and the Node request logger (P95).
import { NextResponse, type NextRequest } from "next/server";
import { clientKey, takeRequest } from "@/lib/server/edge-rate-limit";
import { isAllowedOrigin } from "@/lib/server/request-origin";
import {
  REQUEST_ID_HEADER,
  resolveRequestId,
} from "@/lib/server/request-id";

const buckets = new Map<string, { count: number; resetAt: number }>();

export function proxy(request: NextRequest): NextResponse {
  const requestId = resolveRequestId(request.headers.get(REQUEST_ID_HEADER));
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(REQUEST_ID_HEADER, requestId);

  const forward = (): NextResponse => {
    const response = NextResponse.next({ request: { headers: requestHeaders } });
    response.headers.set(REQUEST_ID_HEADER, requestId);
    return response;
  };

  // Readiness probes must never be throttled (Docker/Caddy health checks).
  if (request.nextUrl.pathname === "/api/v1/health") return forward();

  if (!isAllowedOrigin(request.method, request.headers.get("origin"), request.headers.get("host"))) {
    return NextResponse.json(
      { error: "منبع درخواست معتبر نیست" },
      { status: 403, headers: { [REQUEST_ID_HEADER]: requestId } }
    );
  }

  const decision = takeRequest(clientKey(request.headers), Date.now(), buckets);
  if (!decision.allowed) {
    return NextResponse.json(
      { error: "تعداد درخواست‌ها بیش از حد مجاز است؛ کمی بعد دوباره تلاش کنید" },
      {
        status: 429,
        headers: {
          "Retry-After": String(decision.retryAfterSec),
          [REQUEST_ID_HEADER]: requestId,
        },
      }
    );
  }
  return forward();
}

export const config = { matcher: "/api/:path*" };
