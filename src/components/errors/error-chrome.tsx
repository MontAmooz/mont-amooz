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

  // Chrome links are fragment-only (#/...). On a server error route such as
  // /missing-page they would only change the hash on the same unmatched path,
  // so route them through the root document instead. Capture at document level
  // so links inside Radix portals (sheet, dialog, menus) are covered too.
  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (window.location.pathname === "/") return;
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target instanceof Element ? event.target.closest('a[href^="#/"]') : null;
      const href = target?.getAttribute("href");
      if (!target || !href) return;
      event.preventDefault();
      window.location.assign(`/${href}`);
    }
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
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
