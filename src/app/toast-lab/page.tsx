import type { Metadata } from "next";
import { ToastLab } from "./toast-lab";

export const metadata: Metadata = {
  title: "آزمایشگاه جای دکمهٔ بستن نوتیفیکیشن — مُنت‌آموز",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <ToastLab />;
}
