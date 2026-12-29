"use client";

// مُنت‌آموز — sticky top navbar: logo, search, nav links, upload CTA, user menu, mobile drawer.

import { useEffect, useRef, useState } from "react";
import {
  BookMarked,
  Bookmark,
  BookOpen,
  BookOpenCheck,
  ChevronDown,
  History,
  ClipboardList,
  PencilLine,
  GraduationCap,
  LogOut,
  Menu,
  PlayCircle,
  Plus,
  Search,
  ShieldCheck,
  TrendingUp,
  User,
  Users,
  Video,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { NotificationBell } from "./notification-bell";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useToast } from "@/hooks/use-toast";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";
import { InitialsAvatar, Logo, Spinner } from "./bits";
import { homeHash, navigate, useHashRoute } from "./router";
import { useEduStore } from "./store";

// Desktop bar keeps the four primary destinations; these live under «بیشتر» (and in the mobile drawer).
const SECONDARY_ROUTES = new Set([
  "lessons",
  "lesson",
  "lesson-new",
  "lesson-edit",
  "library",
  "updates",
  "saved",
  "requests",
  "request",
]);

function NavLink({
  hash,
  active,
  children,
}: {
  hash: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <a
      href={hash}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex shrink-0 items-center gap-1.5 whitespace-nowrap border-2 px-3 text-sm font-bold transition-colors duration-150 md:h-9",
        active
          ? "border-edge bg-foreground text-background"
          : "border-transparent text-muted-foreground hover:border-border hover:text-foreground"
      )}
    >
      {children}
    </a>
  );
}

export function Navbar() {
  const route = useHashRoute();
  const { user, openAuth } = useEduStore();
  const { toast } = useToast();

  const [mobileOpen, setMobileOpen] = useState(false);
  // P91.1 — below md the search button opens a real search field, not the drawer.
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);
  const mobileSearchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (searchOpen) mobileSearchRef.current?.focus();
  }, [searchOpen]);

  function goToCreate() {
    setMobileOpen(false);
    if (!user) {
      // P92.6 — after login the upload wizard opens instead of the welcome.
      openAuth("برای بارگذاری جزوه ابتدا وارد حساب کاربری شوید.", "#/create");
      return;
    }
    navigate("#/create");
  }

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = search.trim();
    navigate(homeHash(q ? { q } : {}));
    setMobileOpen(false);
    setSearchOpen(false);
  }

  async function logout() {
    setLoggingOut(true);
    try {
      await api("/auth/logout", { method: "POST" });
      useEduStore.getState().setUser(null);
      toast({ title: "خارج شدید", description: "از حساب کاربری خود خارج شدید." });
      setMobileOpen(false);
      if (["create", "edit", "profile"].includes(route.name)) navigate("#/");
    } catch (err) {
      toast({
        title: "خروج ناموفق بود",
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      });
    } finally {
      setLoggingOut(false);
    }
  }

  function goTeachers() {
    setMobileOpen(false);
    if (route.name !== "home") navigate("#/");
    window.setTimeout(() => {
      document.getElementById("top-teachers")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 250);
  }

  return (
    <header className="sticky top-0 z-50 border-b-2 border-edge bg-card pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4">
        {/* DD-0001 §3.1: menu alone on the start (right) edge on mobile */}
        <Button
          variant="outline"
          size="icon"
          className="order-first h-11 w-11 border-2 border-edge xl:hidden"
          aria-label="باز کردن منو"
          onClick={() => setMobileOpen(true)}
        >
          <Menu className="size-5" aria-hidden="true" />
        </Button>

        {/* logo (RTL start) */}
        <a
          href="#/"
          className="flex min-h-11 min-w-11 shrink-0 items-center gap-2"
          aria-label="مُنت‌آموز — صفحهٔ اصلی"
        >
          <Logo className="h-8 w-auto" />
        </a>

        {/* desktop search */}
        <form
          className="hidden min-w-0 max-w-sm flex-1 md:block xl:min-w-[180px]"
          role="search"
          onSubmit={submitSearch}
        >
          <div className="relative">
            <Search
              className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجو در جزوه‌ها…"
              aria-label="جستجو در جزوه‌ها"
              className="h-10 border-2 border-border bg-card ps-9 focus-visible:border-edge"
            />
          </div>
        </form>

        {/* desktop nav links */}
        <nav className="hidden items-center gap-1 xl:flex" aria-label="ناوبری اصلی">
          <NavLink hash="#/" active={route.name === "home"}>
            <BookOpen className="size-4" aria-hidden="true" /> جزوه‌ها
          </NavLink>
          <NavLink hash="#/courses" active={route.name === "courses" || route.name === "course" || route.name === "learn" || route.name === "learn-course"}>
            <PlayCircle className="size-4" aria-hidden="true" /> دوره‌ها
          </NavLink>
          <NavLink hash="#/market" active={route.name === "market" || route.name === "book" || route.name === "sessions" || route.name === "session"}>
            <GraduationCap className="size-4" aria-hidden="true" /> بازارچهٔ تدریس
          </NavLink>
          <NavLink
            hash="#/exams"
            active={route.name === "exams" || route.name === "exam" || route.name === "exam-new" || route.name === "exam-edit" || route.name === "exam-result"}
          >
            <ClipboardList className="size-4" aria-hidden="true" /> آزمون‌ها
          </NavLink>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={cn(
                  "flex shrink-0 items-center gap-1.5 whitespace-nowrap border-2 px-3 text-sm font-bold transition-colors duration-150 md:h-9",
                  SECONDARY_ROUTES.has(route.name)
                    ? "border-edge bg-foreground text-background"
                    : "border-transparent text-muted-foreground hover:border-border hover:text-foreground"
                )}
              >
                بیشتر <ChevronDown className="size-4" aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56 border-2 border-edge">
              <DropdownMenuItem asChild className="h-11 cursor-pointer gap-2 font-bold">
                <a href="#/lessons">
                  <BookOpenCheck className="size-4" aria-hidden="true" /> درس تعاملی
                </a>
              </DropdownMenuItem>
              <DropdownMenuItem asChild className="h-11 cursor-pointer gap-2 font-bold">
                <a href="#/library">
                  <BookMarked className="size-4" aria-hidden="true" /> کتابخانه
                </a>
              </DropdownMenuItem>
              <DropdownMenuItem asChild className="h-11 cursor-pointer gap-2 font-bold">
                <a href="#/saved">
                  <Bookmark className="size-4" aria-hidden="true" /> ذخیره‌شده‌ها
                </a>
              </DropdownMenuItem>
              <DropdownMenuItem asChild className="h-11 cursor-pointer gap-2 font-bold">
                <a href="#/requests">
                  <PencilLine className="size-4" aria-hidden="true" /> پیشنهادهای اصلاح
                </a>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </nav>

        <div className="flex-1 md:hidden" />

        {/* actions (RTL end) */}
        <div className="flex shrink-0 items-center gap-2">
          <Button
            onClick={goToCreate}
            className="h-11 shrink-0 whitespace-nowrap border-2 border-edge font-black md:h-10"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">بارگذاری جزوه</span>
            <span className="sr-only sm:hidden">بارگذاری جزوه</span>
          </Button>

          {user ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                className="flex h-11 shrink-0 items-center gap-2 whitespace-nowrap border-2 border-transparent px-1 outline-none transition-colors hover:border-border focus-visible:border-edge md:h-10"
                aria-label="حساب کاربری"
              >
                <InitialsAvatar
                  name={user.fullName}
                  className="size-9 border-2 border-edge bg-primary text-sm max-lg:text-[#0B0B0B]"
                />
                <span className="hidden max-w-32 truncate text-sm font-bold md:inline">
                  {user.fullName}
                </span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 border-2 border-edge">
                <DropdownMenuLabel className="font-black">{user.fullName}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="h-11 cursor-pointer gap-2 font-bold"
                  onClick={() => navigate("#/profile")}
                >
                  <User className="size-4" aria-hidden="true" /> پروفایل من
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="h-11 cursor-pointer gap-2 font-bold"
                  onClick={() => navigate("#/library")}
                >
                  <BookMarked className="size-4" aria-hidden="true" /> کتابخانهٔ من
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="h-11 cursor-pointer gap-2 font-bold"
                  onClick={() => navigate("#/saved")}
                >
                  <Bookmark className="size-4" aria-hidden="true" /> ذخیره‌شده‌ها
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="h-11 cursor-pointer gap-2 font-bold"
                  onClick={() => navigate("#/updates")}
                >
                  <History className="size-4" aria-hidden="true" /> تغییرات کتابخانه
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="h-11 cursor-pointer gap-2 font-bold"
                  onClick={() => navigate("#/my-learning")}
                >
                  <TrendingUp className="size-4" aria-hidden="true" /> پیشرفت من
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="h-11 cursor-pointer gap-2 font-bold"
                  onClick={() => navigate("#/wallet")}
                >
                  <Wallet className="size-4" aria-hidden="true" /> کیف پول
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="h-11 cursor-pointer gap-2 font-bold"
                  onClick={() => navigate("#/sessions")}
                >
                  <GraduationCap className="size-4" aria-hidden="true" /> کلاس‌های من
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="h-11 cursor-pointer gap-2 font-bold"
                  onClick={() => navigate("#/learn")}
                >
                  <PlayCircle className="size-4" aria-hidden="true" /> یادگیری من
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="h-11 cursor-pointer gap-2 font-bold"
                  onClick={() => navigate("#/teach")}
                >
                  <Video className="size-4" aria-hidden="true" /> پنل تدریس
                </DropdownMenuItem>
                {user.role === "معلم" && (
                  <DropdownMenuItem
                    className="h-11 cursor-pointer gap-2 font-bold"
                    onClick={() => navigate("#/exams?mine=true")}
                  >
                    <ClipboardList className="size-4" aria-hidden="true" /> آزمون‌های من
                  </DropdownMenuItem>
                )}
                {user.role === "معلم" && (
                  <DropdownMenuItem
                    className="h-11 cursor-pointer gap-2 font-bold"
                    onClick={() => navigate("#/lessons?mine=true")}
                  >
                    <BookOpenCheck className="size-4" aria-hidden="true" /> درس‌های من
                  </DropdownMenuItem>
                )}
                {user.isAdmin && (
                  <DropdownMenuItem
                    className="h-11 cursor-pointer gap-2 font-bold"
                    onClick={() => navigate("#/admin")}
                  >
                    <ShieldCheck className="size-4" aria-hidden="true" /> پنل مدیریت
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="h-11 cursor-pointer gap-2 font-bold text-danger focus:text-danger"
                  onClick={() => void logout()}
                  disabled={loggingOut}
                >
                  {loggingOut ? <Spinner /> : <LogOut className="size-4" aria-hidden="true" />}
                  خروج
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Button
              variant="outline"
              onClick={() => openAuth()}
              className="hidden h-11 border-2 border-edge font-black md:inline-flex md:h-10"
            >
              ورود | ثبت‌نام
            </Button>
          )}

          {/* P11 — notification bell (logged-in users only) */}
          <NotificationBell />

          {/* P91.1 — the search button below md opens its own search field,
              never the navigation drawer; desktop keeps the inline form above. */}
          <Button
            variant="outline"
            size="icon"
            className="h-11 w-11 border-2 border-edge md:hidden"
            aria-label="جستجو"
            aria-expanded={searchOpen}
            aria-controls="mobile-search"
            onClick={() => setSearchOpen((open) => !open)}
          >
            <Search className="size-5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* mobile search field (below md) */}
      {searchOpen && (
        <form
          id="mobile-search"
          role="search"
          onSubmit={submitSearch}
          className="border-t-2 border-edge px-4 py-3 md:hidden"
        >
          <div className="relative">
            <Search
              className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              ref={mobileSearchRef}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجو در جزوه‌ها…"
              aria-label="جستجو در جزوه‌ها"
              className="h-11 border-2 border-border bg-card ps-9"
            />
          </div>
        </form>
      )}

      {/* mobile drawer */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="right" className="w-[300px] gap-0 overflow-y-auto p-0 sm:w-[320px]">
          <SheetHeader className="border-b-2 border-edge">
            <SheetTitle className="flex items-center gap-2 font-black">
              <Logo className="h-6 w-auto" />
            </SheetTitle>
            <SheetDescription className="sr-only">
              منوی ناوبری مُنت‌آموز
            </SheetDescription>
          </SheetHeader>

          <div className="space-y-1 p-4">
            {/* P92.4 — signing in is the first entry for guests, not the last item. */}
            {!user && (
              <Button
                onClick={() => {
                  setMobileOpen(false);
                  openAuth();
                }}
                className="mb-2 h-11 w-full border-2 border-edge font-black"
              >
                ورود | ثبت‌نام
              </Button>
            )}

            {/* P91.1 — the four primary destinations live in the bottom tabs below lg;
                the drawer repeats them only between lg and xl, where no bottom tabs exist. */}
            <a
              href="#/"
              onClick={() => setMobileOpen(false)}
              className="hidden h-11 items-center gap-3 border-2 border-transparent px-3 font-bold whitespace-nowrap hover:border-border lg:flex"
            >
              <BookOpen className="size-5 text-primary" aria-hidden="true" /> خانه
            </a>
            <a
              href="#/library"
              onClick={() => setMobileOpen(false)}
              className="hidden h-11 items-center gap-3 border-2 border-transparent px-3 font-bold whitespace-nowrap hover:border-border lg:flex"
            >
              <BookMarked className="size-5 text-primary" aria-hidden="true" /> کتابخانه
            </a>
            <a
              href="#/courses"
              onClick={() => setMobileOpen(false)}
              className="hidden h-11 items-center gap-3 border-2 border-transparent px-3 font-bold whitespace-nowrap hover:border-border lg:flex"
            >
              <PlayCircle className="size-5 text-primary" aria-hidden="true" /> دوره‌ها
            </a>
            <a
              href="#/sessions"
              onClick={() => setMobileOpen(false)}
              className="hidden h-11 items-center gap-3 border-2 border-transparent px-3 font-bold whitespace-nowrap hover:border-border lg:flex"
            >
              <GraduationCap className="size-5 text-primary" aria-hidden="true" /> کلاس‌ها
            </a>
            <Separator className="my-4 hidden lg:block" />

            <a
              href="#/market"
              onClick={() => setMobileOpen(false)}
              className="flex h-11 items-center gap-3 border-2 border-transparent px-3 font-bold whitespace-nowrap hover:border-border"
            >
              <GraduationCap className="size-5 text-primary" aria-hidden="true" /> بازارچهٔ تدریس
            </a>
            <a
              href="#/exams"
              onClick={() => setMobileOpen(false)}
              className="flex h-11 items-center gap-3 border-2 border-transparent px-3 font-bold whitespace-nowrap hover:border-border"
            >
              <ClipboardList className="size-5 text-primary" aria-hidden="true" /> آزمون‌ها
            </a>
            <a
              href="#/lessons"
              onClick={() => setMobileOpen(false)}
              className="flex h-11 items-center gap-3 border-2 border-transparent px-3 font-bold whitespace-nowrap hover:border-border"
            >
              <BookOpenCheck className="size-5 text-primary" aria-hidden="true" /> درس تعاملی
            </a>
            <a
              href="#/saved"
              onClick={() => setMobileOpen(false)}
              className="flex h-11 items-center gap-3 border-2 border-transparent px-3 font-bold whitespace-nowrap hover:border-border"
            >
              <Bookmark className="size-5 text-primary" aria-hidden="true" /> ذخیره‌شده‌ها
            </a>
            <a
              href="#/updates"
              onClick={() => setMobileOpen(false)}
              className="flex h-11 items-center gap-3 border-2 border-transparent px-3 font-bold whitespace-nowrap hover:border-border"
            >
              <History className="size-5 text-primary" aria-hidden="true" /> تغییرات کتابخانه
            </a>
            <a
              href="#/requests"
              onClick={() => setMobileOpen(false)}
              className="flex h-11 items-center gap-3 border-2 border-transparent px-3 font-bold whitespace-nowrap hover:border-border"
            >
              <PencilLine className="size-5 text-primary" aria-hidden="true" /> پیشنهادهای اصلاح
            </a>
            <button
              type="button"
              onClick={goTeachers}
              className="flex h-11 w-full items-center gap-3 border-2 border-transparent px-3 text-start font-bold hover:border-border"
            >
              <Users className="size-5 text-primary" aria-hidden="true" /> معلم‌های برتر
            </button>

            {user ? (
              <>
                <Separator className="my-4" />
                <p className="px-3 pb-1 text-xs font-bold text-muted-foreground">حساب من</p>
                <a
                  href="#/profile"
                  onClick={() => setMobileOpen(false)}
                  className="flex h-11 items-center gap-3 border-2 border-transparent px-3 font-bold hover:border-border"
                >
                  <User className="size-5 text-gold" aria-hidden="true" /> پروفایل من
                </a>
                <a
                  href="#/my-learning"
                  onClick={() => setMobileOpen(false)}
                  className="flex h-11 items-center gap-3 border-2 border-transparent px-3 font-bold hover:border-border"
                >
                  <TrendingUp className="size-5 text-gold" aria-hidden="true" /> پیشرفت من
                </a>
                <a
                  href="#/wallet"
                  onClick={() => setMobileOpen(false)}
                  className="flex h-11 items-center gap-3 border-2 border-transparent px-3 font-bold hover:border-border"
                >
                  <Wallet className="size-5 text-gold" aria-hidden="true" /> کیف پول
                </a>
                <a
                  href="#/learn"
                  onClick={() => setMobileOpen(false)}
                  className="flex h-11 items-center gap-3 border-2 border-transparent px-3 font-bold hover:border-border"
                >
                  <PlayCircle className="size-5 text-gold" aria-hidden="true" /> یادگیری من
                </a>
                <a
                  href="#/teach"
                  onClick={() => setMobileOpen(false)}
                  className="flex h-11 items-center gap-3 border-2 border-transparent px-3 font-bold hover:border-border"
                >
                  <Video className="size-5 text-gold" aria-hidden="true" /> پنل تدریس
                </a>
                <Button
                  variant="ghost"
                  className="h-11 w-full justify-start gap-3 border-2 border-transparent px-3 font-bold text-danger hover:text-danger"
                  onClick={() => void logout()}
                  disabled={loggingOut}
                >
                  {loggingOut ? <Spinner /> : <LogOut className="size-5" aria-hidden="true" />} خروج
                </Button>
              </>
            ) : null}
          </div>
        </SheetContent>
      </Sheet>
    </header>
  );
}
