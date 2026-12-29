"use client";

// مُنت‌آموز — single-route SPA shell (hash routing).
// Layout: sticky navbar / main (route switch) / sticky footer + global auth dialog.

import { WifiOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AdminView } from "@/components/edu/admin-view";
import { AuthDialog } from "@/components/edu/auth-dialog";
import { AuthRequiredBox } from "@/components/edu/bits";
import BookView from "@/components/edu/book-view";
import ClassroomView from "@/components/edu/classroom-view";
import CourseView from "@/components/edu/course-view";
import CoursesView from "@/components/edu/courses-view";
import { CreateView } from "@/components/edu/create-view";
import { EditView } from "@/components/edu/edit-view";
import { ExamCreateView } from "@/components/edu/exam-create-view";
import { ExamGradeView } from "@/components/edu/exam-grade-view";
import { ExamResultView } from "@/components/edu/exam-result-view";
import { ExamView } from "@/components/edu/exam-view";
import { ExamsView } from "@/components/edu/exams-view";
import { SiteFooter } from "@/components/edu/footer";
import { HomeView } from "@/components/edu/home-view";
import LearnPlayerView from "@/components/edu/learn-player-view";
import LearnView from "@/components/edu/learn-view";
import { LessonCreateView } from "@/components/edu/lesson-create-view";
import { LessonPlayerView } from "@/components/edu/lesson-player-view";
import { LessonsView } from "@/components/edu/lessons-view";
import { LibraryView, SavedView, UpdatesView } from "@/components/edu/library-views";
import MarketView from "@/components/edu/market-view";
import { mobileNavState } from "@/lib/mobile-nav";
import { MobileBottomNav } from "@/components/edu/mobile-bottom-nav";
import { Navbar } from "@/components/edu/navbar";
import { NotificationBell } from "@/components/edu/notification-bell";
import { NotificationsView } from "@/components/edu/notifications-view";
import { OcrReviewView } from "@/components/edu/ocr-review-view";
import { OcrView } from "@/components/edu/ocr-view";
import { PamphletView } from "@/components/edu/pamphlet-view";
import { PamphletHistoryView } from "@/components/edu/pamphlet-history-view";
import { PrivacyView } from "@/components/edu/privacy-view";
import { ProfileView } from "@/components/edu/profile-view";
import { ResetConfirmView } from "@/components/edu/reset-view";
import SubjectView from "@/components/edu/subject-view";
import StudentDashboardView from "@/components/edu/student-dashboard-view";
import TeacherAnalyticsView from "@/components/edu/teacher-analytics-view";
import { TermsView } from "@/components/edu/terms-view";
import { WelcomeView } from "@/components/edu/welcome-view";
import { RequestDetailView } from "@/components/edu/request-detail-view";
import { RequestsView } from "@/components/edu/requests-view";
import { useHashRoute } from "@/components/edu/router";
import SessionsView from "@/components/edu/sessions-view";
import { refreshSession, useEduStore } from "@/components/edu/store";
import TeachView from "@/components/edu/teach-view";
import WalletView from "@/components/edu/wallet-view";
import { HashRequestPath } from "@/components/errors/error-actions";
import {
  ForbiddenScreen,
  NotFoundScreen,
  UnauthorizedScreen,
} from "@/components/errors/error-screens";
import { onUnauthorized } from "@/lib/client";

/** Hash routes that require a signed-in user (page-level gates). */
const PROTECTED_ROUTE_NAMES = new Set<string>([
  "profile",
  "sessions",
  "session",
  "learn",
  "wallet",
  "admin",
  "notifications",
  "edit",
  "exam-new",
  "exam-edit",
  "exam-grade",
  "exam-result",
  "lesson-new",
  "lesson-edit",
  "teacher-analytics",
  "my-learning",
  "ocr",
  "ocr-review",
]);

export default function Page() {
  const route = useHashRoute();
  const user = useEduStore((s) => s.user);
  const sessionLoaded = useEduStore((s) => s.sessionLoaded);
  const [offline, setOffline] = useState(false);

  // bootstrap session once
  useEffect(() => {
    void refreshSession();
  }, []);

  // 401 from any non-auth API means the session expired mid-work: clear the
  // stale user and reopen the auth dialog with a hint + the current hash.
  useEffect(() => {
    return onUnauthorized(() => {
      const state = useEduStore.getState();
      // Only a previously signed-in user can have an expired session; a 401
      // for an anonymous action is handled by its own auth wall/hint.
      if (!state.user || state.authOpen) return;
      state.setUser(null);
      state.openAuth(
        "نشستت منقضی شد؛ برای ادامه دوباره وارد شو.",
        window.location.hash || "#/"
      );
    });
  }, []);

  // Offline banner — the API layer itself also reports offline vs network errors.
  useEffect(() => {
    const sync = () => setOffline(navigator.onLine === false);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  // PL-14: register the minimal service worker (network-first; see public/sw.js).
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, []);

  // P11 — poll unread notification count every 30s while logged in
  const refreshNotifications = useEduStore((s) => s.refreshNotifications);
  useEffect(() => {
    if (!user) return;
    void refreshNotifications(); // initial fetch
    const interval = setInterval(() => void refreshNotifications(), 30_000);
    return () => clearInterval(interval);
  }, [user, refreshNotifications]);

  // scroll behavior on route change (skip the very first render)
  const scrollKey =
    route.name === "home"
      ? `home:${route.params.page ?? 1}`
      : "id" in route && route.id
        ? `${route.name}:${route.id}`
        : route.name;
  const prevScrollKey = useRef(scrollKey);

  useEffect(() => {
    if (prevScrollKey.current === scrollKey) return;
    prevScrollKey.current = scrollKey;
    if (route.name === "home") {
      document.getElementById("browse")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
      window.scrollTo({ top: 0 });
    }
  }, [scrollKey]);

  // Unknown hash path — full 404 screen without the app shell.
  if (route.name === "not-found") {
    return <NotFoundScreen meta={<HashRequestPath />} />;
  }

  // Approved 401/403 screens for gated hash routes (the App Router special
  // files only cover server segments; the SPA is client-routed).
  if (sessionLoaded && !user && PROTECTED_ROUTE_NAMES.has(route.name)) {
    return <UnauthorizedScreen resume />;
  }
  if (route.name === "admin" && sessionLoaded && user && !user.isAdmin) {
    return (
      <ForbiddenScreen description="پنل مدیریت فقط برای مدیر سایت است. این بخش خصوصی است و فقط حساب مدیر سایت به آن دسترسی دارد." />
    );
  }

  function renderView() {
    switch (route.name) {
      case "home":
        return <HomeView params={route.params} />;
      case "pamphlet":
        return <PamphletView key={route.id} id={route.id} />;
      case "history":
        return <PamphletHistoryView key={route.id} id={route.id} />;
      case "create":
        return <CreateView />;
      case "edit":
        return <EditView key={route.id} id={route.id} />;
      case "requests":
        return <RequestsView />;
      case "request":
        return <RequestDetailView key={route.id} id={route.id} />;
      case "user":
        return <ProfileView key={route.id} id={route.id} />;
      case "profile":
        if (!sessionLoaded) {
          return null; // brief blank while session resolves — avoids a login-flash
        }
        return user ? (
          <ProfileView key={user.id} id={user.id} isMe />
        ) : (
          <div className="mx-auto max-w-7xl px-4 py-16">
            <AuthRequiredBox
              title="برای مشاهدهٔ پروفایل خود وارد حساب کاربری شوید"
              hint="پروفایل شما شامل جزوه‌ها، اصلاح‌های پذیرفته‌شده و سهم مالکیت فکریتان است."
            />
          </div>
        );
      // ----- Phase 2 — teaching marketplace -----
      case "market":
        return <MarketView params={route.params} />;
      case "book":
        return <BookView key={route.id} id={route.id} />;
      case "sessions":
        return user ? (
          <SessionsView />
        ) : (
          <div className="mx-auto max-w-7xl px-4 py-16">
            <AuthRequiredBox
              title="برای مشاهدهٔ کلاس‌های خود وارد حساب کاربری شوید"
              hint="جلسات رزروشده و جلساتی که تدریس می‌کنید را اینجا می‌بینید."
            />
          </div>
        );
      case "session":
        return <ClassroomView key={route.id} id={route.id} />;
      case "courses":
        return <CoursesView params={route.params} />;
      case "course":
        return <CourseView key={route.id} id={route.id} />;
      case "learn":
        return user ? (
          <LearnView />
        ) : (
          <div className="mx-auto max-w-7xl px-4 py-16">
            <AuthRequiredBox
              title="برای مشاهدهٔ دوره‌های خود وارد حساب کاربری شوید"
              hint="دوره‌هایی که خریده‌اید و پیشرفتتان اینجا نمایش داده می‌شود."
            />
          </div>
        );
      case "learn-course":
        return <LearnPlayerView key={route.id} id={route.id} />;
      case "teach":
        return <TeachView />;
      case "wallet":
        return user ? (
          <WalletView />
        ) : (
          <div className="mx-auto max-w-7xl px-4 py-16">
            <AuthRequiredBox
              title="برای مشاهدهٔ کیف پول وارد حساب کاربری شوید"
              hint="موجودی، شارژ و تراکنش‌های شما اینجا نمایش داده می‌شود."
            />
          </div>
        );
      // ----- P10 — auth hardening -----
      case "admin":
        if (!sessionLoaded) return null;
        return user ? <AdminView /> : (
          <div className="mx-auto max-w-7xl px-4 py-16">
            <AuthRequiredBox
              title="برای مشاهدهٔ پنل مدیریت وارد حساب کاربری شوید"
              hint="این بخش فقط برای مدیر سایت است."
            />
          </div>
        );
      case "reset":
        return <ResetConfirmView />;
      case "library":
        return <LibraryView />;
      case "saved":
        return <SavedView />;
      case "updates":
        return <UpdatesView />;
      case "notifications":
        if (!sessionLoaded) return null;
        return user ? (
          <NotificationsView />
        ) : (
          <div className="mx-auto max-w-7xl px-4 py-16">
            <AuthRequiredBox
              title="برای دیدن اعلان‌ها وارد حساب کاربری شوید"
              hint="اعلان‌ها فقط برای کاربر واردشده نمایش داده می‌شوند."
            />
          </div>
        );
      // ----- P12 — exam builder -----
      case "exams":
        return <ExamsView mine={route.mine} />;
      case "exam-new":
        if (!sessionLoaded) return null;
        return user ? (
          <ExamCreateView />
        ) : (
          <div className="mx-auto max-w-7xl px-4 py-16">
            <AuthRequiredBox
              title="برای ساخت آزمون وارد حساب کاربری شوید"
              hint="ساخت آزمون مخصوص حساب‌های معلم است."
            />
          </div>
        );
      case "exam-edit":
        if (!sessionLoaded) return null;
        return user ? (
          <ExamCreateView key={route.id} editId={route.id} />
        ) : (
          <div className="mx-auto max-w-7xl px-4 py-16">
            <AuthRequiredBox
              title="برای ویرایش آزمون وارد حساب کاربری شوید"
              hint="فقط نویسندهٔ آزمون می‌تواند ویرایش کند."
            />
          </div>
        );
      case "exam":
        return <ExamView key={route.id} id={route.id} />;
      case "exam-result":
        return <ExamResultView key={route.attemptId} examId={route.id} attemptId={route.attemptId} />;
      case "exam-grade":
        if (!sessionLoaded) return null;
        return user ? (
          <ExamGradeView key={route.attemptId} examId={route.id} attemptId={route.attemptId} />
        ) : (
          <div className="mx-auto max-w-7xl px-4 py-16">
            <AuthRequiredBox
              title="برای تصحیح آزمون وارد حساب کاربری شوید"
              hint="تصحیح فقط برای نویسندهٔ آزمون است."
            />
          </div>
        );
      // ----- P15 — interactive learning -----
      case "lessons":
        return <LessonsView mine={route.mine} />;
      case "lesson-new":
        if (!sessionLoaded) return null;
        return user ? (
          <LessonCreateView />
        ) : (
          <div className="mx-auto max-w-7xl px-4 py-16">
            <AuthRequiredBox
              title="برای ساخت درس تعاملی وارد حساب کاربری شوید"
              hint="ساخت درس تعاملی مخصوص حساب‌های معلم است."
            />
          </div>
        );
      case "lesson-edit":
        if (!sessionLoaded) return null;
        return user ? (
          <LessonCreateView key={route.id} editId={route.id} />
        ) : (
          <div className="mx-auto max-w-7xl px-4 py-16">
            <AuthRequiredBox
              title="برای ویرایش درس وارد حساب کاربری شوید"
              hint="فقط نویسندهٔ درس می‌تواند ویرایش کند."
            />
          </div>
        );
      case "lesson":
        return <LessonPlayerView key={route.id} id={route.id} />;
      // ----- P16 — first-login welcome -----
      case "welcome":
        return <WelcomeView />;
      // ----- P17 — teacher experience & discovery -----
      case "teacher-analytics":
        if (!sessionLoaded) return null;
        return user ? (
          <TeacherAnalyticsView />
        ) : (
          <div className="mx-auto max-w-7xl px-4 py-16">
            <AuthRequiredBox
              title="برای دیدن آمار جزوه‌ها وارد حساب کاربری شوید"
              hint="آمار فقط برای نویسندهٔ جزوه‌ها نمایش داده می‌شود."
            />
          </div>
        );
      case "subject":
        return <SubjectView key={route.subject} subject={route.subject} />;
      // ----- P18 — student learning dashboard -----
      case "my-learning":
        if (!sessionLoaded) return null;
        return user ? (
          <StudentDashboardView />
        ) : (
          <div className="mx-auto max-w-7xl px-4 py-16">
            <AuthRequiredBox
              title="برای دیدن پیشرفت خود وارد حساب کاربری شوید"
              hint="پیشرفت درس‌ها، آزمون‌ها، دوره‌ها و کلاس‌های شما اینجا جمع می‌شود."
            />
          </div>
        );
      // ----- P28 — legal & trust pages -----
      case "terms":
        return <TermsView />;
      case "privacy":
        return <PrivacyView />;
      // ----- P31.6 — OCR review -----
      case "ocr":
        if (!sessionLoaded) return null;
        return user ? (
          <OcrView />
        ) : (
          <div className="mx-auto max-w-7xl px-4 py-16">
            <AuthRequiredBox
              title="برای مشاهدهٔ تبدیل‌های OCR وارد حساب کاربری شوید"
              hint="تبدیل‌های متن و فرمول فقط برای صاحب آن‌ها (و مدیر) قابل مشاهده است."
            />
          </div>
        );
      case "ocr-review":
        if (!sessionLoaded) return null;
        return user ? (
          <OcrReviewView key={route.id} jobId={route.id} />
        ) : (
          <div className="mx-auto max-w-7xl px-4 py-16">
            <AuthRequiredBox
              title="برای بازبینی تبدیل OCR وارد حساب کاربری شوید"
              hint="پیش‌نویس‌های OCR فقط برای نویسندهٔ جزوه (و مدیر به‌صورت خواندنی) قابل مشاهده‌اند."
            />
          </div>
        );
      default:
        return <HomeView params={{}} />;
    }
  }

  // DD-0001 §3.3/§2.10: reserve room for the fixed bottom nav (mobile only,
  // hidden in the reader) so the footer never sits under it.
  const showMobileNav = mobileNavState(route.name).visible;

  return (
    <div
      className={`flex min-h-screen flex-col bg-background${
        showMobileNav ? " pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-0" : ""
      }`}
    >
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
      <main className="flex-1">{renderView()}</main>
      <SiteFooter />
      <MobileBottomNav />
      <AuthDialog />
    </div>
  );
}
