"use client";

// Root error boundary — unexpected render/runtime errors in any route below
// the root layout. Next 16 passes `retry` (re-fetch + re-render) stably.

import { useEffect } from "react";
import { House, RotateCcw, ServerCrash } from "lucide-react";
import { ErrorScreen } from "@/components/errors/error-screens";

export default function ErrorPage({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest =
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof (error as { digest?: unknown }).digest === "string"
      ? (error as { digest: string }).digest
      : null;

  return (
    <ErrorScreen
      status={500}
      code="۵۰۰"
      tone="danger"
      icon={ServerCrash}
      kicker="خطای غیرمنتظره"
      title="مشکلی در نمایش این صفحه پیش آمد"
      description="اشکالی در نمایش این صفحه پیش آمد؛ کاری که می‌کردی احتمالاً ذخیره شده. یک بار دیگر امتحان کن؛ اگر درست نشد، کد پیگیری را برای ما بفرست."
      actions={
        <>
          <button
            type="button"
            className="err-btn err-btn-primary"
            onClick={() => retry()}
          >
            <RotateCcw aria-hidden="true" />
            تلاش دوباره
          </button>
          <a href="/" className="err-btn">
            <House aria-hidden="true" />
            بازگشت به خانه
          </a>
        </>
      }
      meta={
        digest ? (
          <>
            <span>کد پیگیری:</span>
            <span className="err-meta-value" dir="ltr">
              {digest}
            </span>
          </>
        ) : undefined
      }
    />
  );
}
