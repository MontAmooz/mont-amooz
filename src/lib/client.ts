// مُنت‌آموز — client-side API helper (Task 2-b, frontend)
// All requests go to the same-origin /api/v1 base; the ma_session cookie rides along.

const BASE = "/api/v1";

export class ApiError extends Error {
  status: number;
  /** True when the browser is offline (status 0); false for other failures. */
  offline: boolean;

  constructor(message: string, status: number, offline = false) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.offline = offline;
  }
}

type UnauthorizedListener = () => void;
const unauthorizedListeners = new Set<UnauthorizedListener>();

/** Bumped after every successful login/register so late 401s from older requests are ignored. */
let authEpoch = 0;

export function bumpAuthEpoch(): void {
  authEpoch += 1;
}

/** Subscribe to global 401s (expired session). Returns an unsubscribe function. */
export function onUnauthorized(listener: UnauthorizedListener): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

/** Auth endpoints answer 401 for their own form error (e.g. wrong password). */
const AUTH_401_EXEMPT = /^\/auth\/(login|register|reset\/confirm)(\/|$)/;

function notifyUnauthorized(path: string, requestEpoch: number): void {
  if (AUTH_401_EXEMPT.test(path) || requestEpoch !== authEpoch) return;
  for (const listener of [...unauthorizedListeners]) listener();
}

/** Human-readable Persian fallback per HTTP status. */
function fallbackMessage(status: number): string {
  switch (status) {
    case 400:
      return "درخواست نامعتبر است.";
    case 401:
      return "برای این کار باید وارد حساب کاربری شوید.";
    case 403:
      return "اجازهٔ انجام این کار را ندارید.";
    case 404:
      return "موردی که دنبالش بودید پیدا نشد.";
    case 409:
      return "این مورد از قبل وجود دارد.";
    case 429:
      return "درخواست‌ها بیش از حد مجاز است؛ کمی صبر کن و دوباره تلاش کن.";
    case 500:
      return "خطای سرور؛ لطفاً کمی بعد دوباره تلاش کنید.";
    case 503:
      return "سرویس موقتاً در دسترس نیست؛ کمی بعد دوباره تلاش کن.";
    default:
      return "خطای نامشخص در ارتباط با سرور.";
  }
}

export interface ApiOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  /** JSON body — automatically serialized with the right Content-Type. */
  json?: unknown;
  /** Multipart body (file uploads) — Content-Type is set by the browser. */
  form?: FormData;
  signal?: AbortSignal;
}

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const { method = "GET", json, form, signal } = options;
  const requestEpoch = authEpoch;

  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      credentials: "same-origin",
      headers: json !== undefined ? { "Content-Type": "application/json" } : undefined,
      body:
        json !== undefined
          ? JSON.stringify(json)
          : form !== undefined
            ? form
            : undefined,
      signal,
    });
  } catch {
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    throw new ApiError(
      offline
        ? "اتصال به اینترنت قطع است؛ برای ادامه اتصال خود را بررسی کن."
        : "ارتباط با سرور برقرار نشد؛ اتصال خود را بررسی کن و دوباره تلاش کن.",
      0,
      offline
    );
  }

  let data: unknown = null;
  const text = await res.text().catch(() => "");
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      // non-JSON body — treat as null
    }
  }

  if (!res.ok) {
    const message =
      data &&
      typeof data === "object" &&
      "error" in data &&
      typeof (data as { error: unknown }).error === "string"
        ? (data as { error: string }).error
        : fallbackMessage(res.status);
    if (res.status === 401) notifyUnauthorized(path, requestEpoch);
    throw new ApiError(message, res.status);
  }

  return (data ?? {}) as T;
}
