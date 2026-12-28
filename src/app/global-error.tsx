"use client";

// Catastrophic boundary — replaces the root layout when it crashes, so it
// must ship its own <html>/<body>, styles and fonts.

import { useEffect } from "react";
import { JetBrains_Mono, Vazirmatn } from "next/font/google";
import { GlobalErrorScreen } from "@/components/errors/global-error-screen";
import "./globals.css";

const vazir = Vazirmatn({
  variable: "--font-vazir",
  subsets: ["arabic", "latin"],
  weight: ["400", "700", "800", "900"],
});

const mono = JetBrains_Mono({
  variable: "--font-mono-code",
  subsets: ["latin"],
  weight: ["400", "700"],
});

export default function GlobalError({ error }: { error: unknown }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="fa" dir="rtl" className={`${vazir.variable} ${mono.variable}`}>
      <body className="antialiased">
        <GlobalErrorScreen />
      </body>
    </html>
  );
}
