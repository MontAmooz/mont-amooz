import type { Metadata } from "next";
import { ErrorLab } from "./error-lab";

export const metadata: Metadata = {
  title: "آزمایشگاه صفحات خطا — مُنت‌آموز",
  description: "بارش فکری و پیش‌نمایش زندهٔ همهٔ صفحات و حالت‌های خطا در مُنت‌آموز.",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <ErrorLab />;
}
