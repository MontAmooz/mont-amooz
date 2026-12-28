import type { Metadata } from "next";
import { NotFoundScreen } from "@/components/errors/error-screens";

export const metadata: Metadata = {
  title: "۴۰۴ — صفحه پیدا نشد | مُنت‌آموز",
  robots: { index: false, follow: false },
};

// Root 404 — catches every unmatched URL and notFound() call.
export default function NotFound() {
  return <NotFoundScreen />;
}
