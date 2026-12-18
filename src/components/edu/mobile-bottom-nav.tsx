"use client";

// DD-0001 §3.3 — four-tab bottom navigation for the dark mobile shell.
// Visible below lg only; hidden in the reader. Active tab
// gets an elevated pill + accent icon, never color alone (§2.11).

import { BookOpen, CalendarDays, GraduationCap, House } from "lucide-react";
import { MOBILE_TABS, mobileNavState, type MobileTab } from "@/lib/mobile-nav";
import { cn } from "@/lib/utils";
import { useHashRoute } from "./router";

const TAB_ICONS: Record<MobileTab["id"], typeof House> = {
  home: House,
  library: BookOpen,
  courses: GraduationCap,
  sessions: CalendarDays,
};

export function MobileBottomNav() {
  const route = useHashRoute();
  const { visible, active } = mobileNavState(route.name);
  if (!visible) return null;

  return (
    <nav
      aria-label="ناوبری موبایل"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <div className="flex">
        {MOBILE_TABS.map((tab) => {
          const Icon = TAB_ICONS[tab.id];
          const isActive = active === tab.id;
          return (
            <a
              key={tab.id}
              href={tab.hash}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex min-h-11 flex-1 items-center justify-center px-1 py-1.5 text-xs font-bold transition-colors",
                isActive ? "text-foreground" : "text-muted-foreground hover:text-foreground"
              )}
            >
              <span
                className={cn(
                  "flex flex-col items-center gap-0.5 rounded-full px-3 py-1.5",
                  isActive && "bg-muted"
                )}
              >
                <Icon
                  className={cn("size-5", isActive ? "text-primary" : "text-muted-foreground")}
                  aria-hidden="true"
                />
                {tab.label}
              </span>
            </a>
          );
        })}
      </div>
    </nav>
  );
}
