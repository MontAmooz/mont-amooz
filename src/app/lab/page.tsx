import type { Metadata } from "next";
import { LabView } from "./lab-view";

export const metadata: Metadata = {
  title: "لابراتوار — بازطراحی سرویس جزوه — مُنت‌آموز",
  description: "بازطراحی سرویس جزوه برای دانش‌آموز و معلم مدرسه: قفسهٔ مبحث، پیشنهاد اصلاح، دریافت PDF و واژه‌های فارسی — با گزینه‌های انتخابی.",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <LabView />;
}
