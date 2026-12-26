// P95 — Next.js instrumentation entry (src/instrumentation.ts).
// Rationale and operational notes: docs/ARCHITECTURE.md §5, docs/DEPLOYMENT.md §6.1.
import type { Instrumentation } from "next";

// register() runs once per server instance before requests are handled. In the
// Node.js runtime it installs the central API request logger at the HTTP
// boundary (src/lib/server/request-log-node.ts).
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { installHttpRequestLogging } = await import("./lib/server/request-log-node");
    installHttpRequestLogging();
  }
}

// onRequestError logs unhandled request errors with the same x-request-id.
export const onRequestError: Instrumentation.onRequestError = async (
  error,
  request,
  context
) => {
  const { logRequestError } = await import("./lib/server/request-log");
  logRequestError(error, request, context);
};
