import type { Metadata, Viewport } from "next";
import { Vazirmatn, JetBrains_Mono, Darker_Grotesque } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";

const vazir = Vazirmatn({
  variable: "--font-vazir",
  subsets: ["arabic", "latin"],
  weight: ["300", "400", "500", "600", "700", "800", "900"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono-code",
  subsets: ["latin"],
  weight: ["400", "500", "700"],
});

const darkerGrotesque = Darker_Grotesque({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["500", "700", "900"],
});

export const metadata: Metadata = {
  title: "مُنت‌آموز — کتابخانهٔ زندهٔ جزوه‌های درسی ایران",
  description:
    "مرجع آزاد و مشارکتی جزوه‌های درسی؛ معلم‌ها جزوه می‌گذارند، جامعه بهبود می‌دهد. فورک، پیشنهاد ادغام، رتبه‌بندی و تاریخچهٔ نسخه‌ها — مثل گیت‌هاب، برای آموزش.",
  keywords: ["جزوه", "آموزش", "متن‌باز", "معلم", "دانش‌آموز", "مُنت‌آموز", "جزوه رایگان"],
  // PL-14: installable PWA (manifest + icons generated from the logo).
  manifest: "/manifest.webmanifest",
  icons: { icon: "/logo.svg", apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, statusBarStyle: "default", title: "مُنت‌آموز" },
};

// DD-0001 §2.10: edge-to-edge viewport so env(safe-area-inset-*) works;
// browser chrome follows the same split as the shell (dark < lg, brand ≥ lg).
export const viewport: Viewport = {
  themeColor: [
    { media: "(max-width: 1023px)", color: "#0B0B0B" },
    { media: "(min-width: 1024px)", color: "#dd614c" },
  ],
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fa" dir="rtl" suppressHydrationWarning>
      {/* Browser extensions (e.g. Grammarly) inject data-* attributes on <body> before hydration. */}
      <body
        suppressHydrationWarning
        className={`${vazir.variable} ${jetbrainsMono.variable} ${darkerGrotesque.variable} antialiased bg-background text-foreground`}
      >
        {children}
        <Toaster />
      </body>
    </html>
  );
}
