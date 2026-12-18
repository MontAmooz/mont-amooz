// DD-0001 §3.3 — four-tab bottom navigation (mobile shell, PL-04).
// Tabs are ordered start → end for RTL: خانه rightmost, کلاس‌ها leftmost.
// The reader (pamphlet + its history page) replaces the shell chrome.

export interface MobileTab {
  /** internal id used for active-state matching */
  id: "home" | "library" | "courses" | "sessions";
  label: string;
  hash: string;
}

export const MOBILE_TABS: MobileTab[] = [
  { id: "home", label: "خانه", hash: "#/" },
  { id: "library", label: "کتابخانه", hash: "#/library" },
  { id: "courses", label: "دوره‌ها", hash: "#/courses" },
  { id: "sessions", label: "کلاس‌ها", hash: "#/sessions" },
];

const LIBRARY_ROUTES = new Set(["library", "saved", "updates"]);
const COURSES_ROUTES = new Set(["courses", "course", "learn", "learn-course"]);
const SESSIONS_ROUTES = new Set(["sessions", "session"]);
const READER_ROUTES = new Set(["pamphlet", "history"]);

/** Bottom-nav visibility + active tab for a hash-router route name. */
export function mobileNavState(routeName: string): {
  visible: boolean;
  active: MobileTab["id"] | null;
} {
  if (READER_ROUTES.has(routeName)) return { visible: false, active: null };
  if (routeName === "home") return { visible: true, active: "home" };
  if (LIBRARY_ROUTES.has(routeName)) return { visible: true, active: "library" };
  if (COURSES_ROUTES.has(routeName)) return { visible: true, active: "courses" };
  if (SESSIONS_ROUTES.has(routeName)) return { visible: true, active: "sessions" };
  return { visible: true, active: null };
}
