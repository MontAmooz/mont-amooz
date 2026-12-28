"use client";

// Service shell for full-page errors rendered outside page.tsx (Next special
// files and /lab2 demos): real Navbar, offline banner, SiteFooter,
// MobileBottomNav and AuthDialog — the same chrome every other page has.

import { WifiOff } from "lucide-react";
import { useEffect, useState } from "react";
import { AuthDialog } from "@/components/edu/auth-dialog";
import { SiteFooter } from "@/components/edu/footer";
import { MobileBottomNav } from "@/components/edu/mobile-bottom-nav";
import { Navbar } from "@/components/edu/navbar";
import { refreshSession, useEduStore } from "@/components/edu/store";

export function ErrorShell({ children }: { children: React.ReactNode }) {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (!useEduStore.getState().sessionLoaded) void refreshSession();

    const sync = () => setOffline(navigator.onLine === false);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-background pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-0">
      <Navbar />
      {offline && (
        <div
          role="status"
          data-offline-banner
          className="border-b-2 border-gold bg-gold/15 px-4 py-2 text-sm font-bold text-[#7a5c1e] max-lg:text-[#E8C97A]"
        >
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <WifiOff className="size-4 shrink-0" aria-hidden="true" />
              اتصال به اینترنت قطع است؛ جزوه‌های ذخیره‌شده در دسترس‌اند و بقیه وقتی وصل شوی برمی‌گردند.
            </span>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="underline underline-offset-4"
            >
              تلاش دوباره
            </button>
          </div>
        </div>
      )}
      <main className="flex-1">{children}</main>
      <SiteFooter />
      <MobileBottomNav />
      <AuthDialog />
    </div>
  );
}
