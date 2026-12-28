// Live demo triggers for /lab2. The 401/403/404/500 kinds use the real Next
// special files (unauthorized/forbidden/not-found/error); 503/429/offline and
// the standalone global-error preview render the shared screens directly.

import type { Metadata } from "next";
import { forbidden, notFound, unauthorized } from "next/navigation";
import { CloudOff, Construction, Hourglass, House, RotateCcw, WifiOff } from "lucide-react";
import { ReloadButton } from "@/components/errors/error-actions";
import { ErrorScreen } from "@/components/errors/error-screens";
import { GlobalErrorScreen } from "@/components/errors/global-error-screen";

export const metadata: Metadata = {
  title: "نمایش صفحهٔ خطا — آزمایشگاه مُنت‌آموز",
  robots: { index: false, follow: false },
};

function RetryActions() {
  return (
    <>
      <ReloadButton className="err-btn err-btn-primary">
        <RotateCcw aria-hidden="true" />
        تلاش دوباره
      </ReloadButton>
      <a href="/#/" className="err-btn">
        <House aria-hidden="true" />
        بازگشت به خانه
      </a>
    </>
  );
}

export default async function ErrorDemoPage({
  params,
}: {
  params: Promise<{ kind: string }>;
}) {
  const { kind } = await params;

  switch (kind) {
    case "404":
      notFound();
    case "401":
      unauthorized();
    case "403":
      forbidden();
    case "500":
      throw new Error("خطای آزمایشی برای نمایش صفحهٔ ۵۰۰");
    case "global":
      return <GlobalErrorScreen />;
    case "503":
      return (
        <ErrorScreen
          status={503}
          code="۵۰۳"
          tone="warning"
          icon={Construction}
          kicker="موقتاً در دسترس نیست"
          title="الان در دسترس نیستیم"
          description="سرویس موقتاً در دسترس نیست؛ یا در حال به‌روزرسانی هستیم یا بخشی از سرویس جواب نمی‌دهد. چند دقیقهٔ دیگر دوباره امتحان کن."
          actions={<RetryActions />}
        />
      );
    case "429":
      return (
        <ErrorScreen
          status={429}
          code="۴۲۹"
          tone="warning"
          icon={Hourglass}
          kicker="درخواست بیش از حد"
          title="یک‌کم آرام‌تر"
          description="درخواست‌های زیادی فرستاده‌ای و سرویس برای جلوگیری از فشار، کمی استراحت می‌خواهد. چند لحظه صبر کن و دوباره تلاش کن."
          actions={<RetryActions />}
        />
      );
    case "network":
      return (
        <ErrorScreen
          status={0}
          code="شبکه"
          codeWord
          tone="danger"
          icon={CloudOff}
          kicker="خطای شبکه"
          title="ارتباط با سرور برقرار نشد"
          description="درخواست به سرور نرسید یا پاسخ آن کامل برنگشت. اتصال اینترنت را بررسی کن و یک بار دیگر تلاش کن؛ اگر باز هم تکرار شد، چند دقیقهٔ دیگر سر بزن."
          actions={<RetryActions />}
        />
      );
    case "offline":
      return (
        <ErrorScreen
          status={0}
          code="آفلاین"
          codeWord
          tone="muted"
          icon={WifiOff}
          kicker="قطع اتصال"
          title="اتصال به اینترنت قطع است"
          description="اینترنت قطع است یا اتصال برقرار نشد. جزوه‌هایی که قبلاً ذخیره کرده‌ای در حالت آفلاین در دسترس‌اند؛ بقیهٔ صفحه‌ها وقتی وصل شوی برمی‌گردند."
          actions={<RetryActions />}
        />
      );
    default:
      notFound();
  }
}
