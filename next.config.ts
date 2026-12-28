import type { NextConfig } from "next";

// Baseline security headers for every route. HSTS is added only behind HTTPS
// (COOKIE_SECURE=true) so localhost stays reachable over plain http in dev/e2e.
//
// CSP (P51): Next injects inline bootstrap scripts and styles, so those two
// directives keep 'unsafe-inline' until a nonce-based CSP is possible (it needs
// every page to render dynamically). Everything else stays same-origin:
//   - ws:/wss: for the socket.io classroom (through Caddy on the same origin)
//   - blob:/data: for upload previews and KaTeX fonts
//   - 'unsafe-eval' only in dev (Turbopack HMR runtime)
const isProd = process.env.NODE_ENV === "production";
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' ws: wss:",
  "media-src 'self' blob:",
  "frame-src 'self' blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  ...(process.env.COOKIE_SECURE === "true"
    ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }]
    : []),
];

const nextConfig: NextConfig = {
  output: "standalone",
  reactStrictMode: false,
  experimental: {
    // The proxy layer buffers API request bodies (default 10MB). Attachment
    // uploads accept up to 20MB, so without a higher cap the body is dropped
    // and the route answers "invalid data" instead of its own size error.
    proxyClientMaxBodySize: "25mb",
    // Enables forbidden()/unauthorized() for the 403/401 pages (forbidden.tsx / unauthorized.tsx, previewed in /lab2).
    authInterrupts: true,
  },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default nextConfig;
