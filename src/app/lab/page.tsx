import type { Metadata } from "next";
import { LabView } from "./lab-view";

export const metadata: Metadata = {
  title: "لابراتوار — «نمی‌دانم» و بازخورد جامعه — مُنت‌آموز",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <LabView />;
}
