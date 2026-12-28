"use client";

// مُنت‌آموز — PL-06: library, saved (bookmarks) and updates views, plus the
// save/bookmark controls and the home strip.
//
// Structure follows the owner-approved hybrid direction (final-hybrid):
// D-005 compact list rows (not a card grid), D-007 version labels, D-017 gold
// only for the version badge, D-011/D-025 updates limited to the user's own
// library. The full dark mobile frame is PL-04 scope, so the visual language
// stays the app's existing one.

import { BookMarked, Bookmark, BookmarkCheck, History, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { api } from "@/lib/client";
import { faNumber, faRelative } from "@/lib/format";
import type { BookmarkItem, LibraryItem, NotificationItem } from "@/lib/types";
import { cn } from "@/lib/utils";
import { AuthRequiredBox, EmptyBox, ErrorBox, PageSkeleton, Spinner } from "./bits";
import { useFetch } from "./hooks";
import { NotificationRow } from "./notifications-view";
import { navigate } from "./router";
import { useEduStore } from "./store";

const LOGIN_HINT =
  "کتابخانه و بوکمارک‌ها روی حساب شما ذخیره می‌شوند و بین دستگاه‌ها همگام می‌شوند.";

/** Gold is reserved for the version/publish indicator (D-008/D-017). */
function VersionBadge({ version, unseen }: { version: number | null; unseen?: boolean }) {
  if (version === null) return null;
  return (
    <span className="inline-flex items-center gap-1 border border-gold bg-gold/10 px-1.5 py-0.5 text-[11px] font-black text-[#8a6a24] max-lg:text-[#E8C97A]">
      <History className="size-3" aria-hidden="true" />
      نسخهٔ {faNumber(version)}
      {unseen && <span className="text-primary">· تازه</span>}
    </span>
  );
}

function MetaLine({ children }: { children: React.ReactNode }) {
  return <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">{children}</div>;
}

function LibraryRow({ item, onChanged }: { item: LibraryItem; onChanged: () => void }) {
  const { toast } = useToast();
  const [removing, setRemoving] = useState(false);

  async function remove() {
    setRemoving(true);
    try {
      await api(`/library/${item.pamphletId}`, { method: "DELETE" });
      toast({ title: "از کتابخانه حذف شد", description: item.title });
      onChanged();
    } catch (error) {
      toast({
        title: "حذف ناموفق بود",
        description: error instanceof Error ? error.message : undefined,
        variant: "destructive",
      });
    } finally {
      setRemoving(false);
    }
  }

  return (
    <li className="flex items-start gap-3 border-b border-border py-3 last:border-b-0">
      <div className="min-w-0 flex-1">
        <a href={`#/pamphlet/${item.pamphletId}`} className="font-black leading-6 hover:text-primary">
          {item.title}
        </a>
        <MetaLine>
          <span>
            {item.stage} · {item.grade} · {item.subject ?? "نمی‌دانم"}
          </span>
          <span>{item.authorName}</span>
          <VersionBadge version={item.versionNumber} unseen={item.unseen} />
          {item.bookmarked && (
            <span className="inline-flex items-center gap-1 text-gold" title="بوکمارک شده">
              <Bookmark className="size-3.5 fill-current" aria-hidden="true" /> بوکمارک
            </span>
          )}
          {!item.available && <span className="font-bold text-danger">در دسترس نیست</span>}
        </MetaLine>
        <p className="mt-1 text-[11px] text-muted-foreground">
          {item.lastOpenedAt
            ? `آخرین بازکردن ${faRelative(item.lastOpenedAt)}`
            : `افزودن ${faRelative(item.addedAt)}`}
        </p>
      </div>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => void remove()}
        disabled={removing}
        aria-label={`حذف «${item.title}» از کتابخانه`}
        className="h-9 shrink-0 text-muted-foreground hover:text-danger"
      >
        {removing ? <Spinner /> : <Trash2 className="size-4" aria-hidden="true" />}
      </Button>
    </li>
  );
}

function BookmarkRow({ item, onChanged }: { item: BookmarkItem; onChanged: () => void }) {
  const { toast } = useToast();
  const [removing, setRemoving] = useState(false);

  async function remove() {
    setRemoving(true);
    try {
      await api(`/bookmarks/${item.pamphletId}`, { method: "DELETE" });
      toast({ title: "بوکمارک حذف شد", description: item.title });
      onChanged();
    } catch (error) {
      toast({
        title: "حذف ناموفق بود",
        description: error instanceof Error ? error.message : undefined,
        variant: "destructive",
      });
    } finally {
      setRemoving(false);
    }
  }

  return (
    <li className="flex items-start gap-3 border-b border-border py-3 last:border-b-0">
      <div className="min-w-0 flex-1">
        <a href={`#/pamphlet/${item.pamphletId}`} className="font-black leading-6 hover:text-primary">
          {item.title}
        </a>
        <MetaLine>
          <span>
            {item.stage} · {item.grade} · {item.subject ?? "نمی‌دانم"}
          </span>
          <VersionBadge version={item.versionNumber} />
          <span>بوکمارک {faRelative(item.createdAt)}</span>
        </MetaLine>
      </div>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => void remove()}
        disabled={removing}
        aria-label={`حذف بوکمارک «${item.title}»`}
        className="h-9 shrink-0 text-muted-foreground hover:text-danger"
      >
        {removing ? <Spinner /> : <Trash2 className="size-4" aria-hidden="true" />}
      </Button>
    </li>
  );
}

function ViewHeader({ title, description }: { title: string; description: string }) {
  return (
    <header className="border-b-2 border-edge pb-4">
      <h1 className="text-2xl font-black md:text-3xl">{title}</h1>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
    </header>
  );
}

export function LibraryView() {
  const user = useEduStore((s) => s.user);
  const list = useFetch(() => api<{ items: LibraryItem[] }>("/library"), [user?.id], {
    enabled: !!user,
  });

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <AuthRequiredBox title="برای دیدن کتابخانه وارد حساب کاربری شوید" hint={LOGIN_HINT} />
      </div>
    );
  }
  if (list.loading && !list.data) return <PageSkeleton />;
  if (list.error) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <ErrorBox message={list.error} onRetry={list.retry} status={list.errorStatus} offline={list.errorOffline} />
      </div>
    );
  }
  const items = list.data?.items ?? [];
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <ViewHeader
        title="کتابخانهٔ من"
        description="جزوه‌هایی که به کتابخانه‌تان اضافه کرده‌اید یا با ثبت‌نام در دوره به دست آورده‌اید. فهرست فشرده است تا در موبایل بیشتر ببینید."
      />
      {items.length === 0 ? (
        <div className="mt-6">
          <EmptyBox
            title="کتابخانهٔ شما خالی است"
            description="از صفحهٔ هر جزوه آن را به کتابخانه اضافه کنید تا اینجا بماند."
            action={
              <a href="#/" className="text-sm font-black text-primary underline decoration-2 underline-offset-4">
                رفتن به جزوه‌ها
              </a>
            }
          />
        </div>
      ) : (
        <ul className="mt-2" aria-label="جزوه‌های کتابخانه">
          {items.map((item) => (
            <LibraryRow key={item.id} item={item} onChanged={list.retry} />
          ))}
        </ul>
      )}
    </div>
  );
}

export function SavedView() {
  const user = useEduStore((s) => s.user);
  const list = useFetch(() => api<{ items: BookmarkItem[] }>("/bookmarks"), [user?.id], {
    enabled: !!user,
  });

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <AuthRequiredBox title="برای دیدن بوکمارک‌ها وارد حساب کاربری شوید" hint={LOGIN_HINT} />
      </div>
    );
  }
  if (list.loading && !list.data) return <PageSkeleton />;
  if (list.error) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <ErrorBox message={list.error} onRetry={list.retry} status={list.errorStatus} offline={list.errorOffline} />
      </div>
    );
  }
  const items = list.data?.items ?? [];
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <ViewHeader
        title="ذخیره‌شده‌ها"
        description="بوکمارک‌های شما. بوکمارک سبک است و جدا از عضویت کتابخانه؛ اعلان نسخهٔ جدید هم برای همین‌ها می‌آید."
      />
      {items.length === 0 ? (
        <div className="mt-6">
          <EmptyBox
            title="هنوز چیزی ذخیره نکرده‌اید"
            description="در صفحهٔ جزوه روی «بوکمارک» بزنید تا اینجا جمع شوند."
            action={
              <a href="#/" className="text-sm font-black text-primary underline decoration-2 underline-offset-4">
                دیدن جزوه‌ها
              </a>
            }
          />
        </div>
      ) : (
        <ul className="mt-2" aria-label="بوکمارک‌ها">
          {items.map((item) => (
            <BookmarkRow key={item.pamphletId} item={item} onChanged={list.retry} />
          ))}
        </ul>
      )}
    </div>
  );
}

export function UpdatesView() {
  const user = useEduStore((s) => s.user);
  const refreshBell = useEduStore((s) => s.refreshNotifications);
  // PL-13 (D-011/D-025): version-change notifications for bookmarkers ...
  const notifications = useFetch(
    () => api<{ items: NotificationItem[] }>("/notifications?pageSize=50"),
    [user?.id],
    { enabled: !!user }
  );
  // ... plus library pamphlets whose version is newer than the last open.
  const library = useFetch(() => api<{ items: LibraryItem[] }>("/library"), [user?.id], {
    enabled: !!user,
  });

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <AuthRequiredBox title="برای دیدن تغییرات کتابخانه وارد حساب کاربری شوید" hint={LOGIN_HINT} />
      </div>
    );
  }
  if ((notifications.loading && !notifications.data) || (library.loading && !library.data)) {
    return <PageSkeleton />;
  }
  if (notifications.error) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <ErrorBox message={notifications.error} onRetry={notifications.retry} status={notifications.errorStatus} offline={notifications.errorOffline} />
      </div>
    );
  }

  const versionNotifications = (notifications.data?.items ?? []).filter(
    (n) => n.type === "PAMPHLET_VERSION_PUBLISHED"
  );
  const notified = new Set(versionNotifications.map((n) => n.relatedId).filter(Boolean));
  const unseen = (library.data?.items ?? []).filter(
    (item) => item.unseen && item.available && !notified.has(item.pamphletId)
  );

  async function openNotification(n: NotificationItem) {
    try {
      if (!n.readAt) {
        await api(`/notifications/${n.id}/read`, { method: "POST" });
        refreshBell();
        notifications.retry();
      }
    } catch {
      /* navigation still helps */
    }
    if (n.linkUrl) navigate(n.linkUrl);
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <ViewHeader
        title="تغییرات کتابخانه"
        description="نسخه‌های تازهٔ جزوه‌هایی که بوکمارک یا در کتابخانه ذخیره کرده‌اید. اعلان نسخهٔ جدید برای بوکمارک‌کنندگان می‌آید و خواندن هر مورد آن را «دیده‌شده» می‌کند."
      />

      {versionNotifications.length > 0 && (
        <section className="mt-6">
          <h2 className="text-sm font-black text-muted-foreground">اعلان‌های نسخهٔ جدید</h2>
          <ul className="mt-2 divide-y divide-border border-2 border-edge bg-card" aria-label="اعلان‌های نسخهٔ جدید">
            {versionNotifications.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => void openNotification(n)}
                  className="w-full p-4 text-start transition-colors hover:bg-muted"
                >
                  <NotificationRow n={n} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {unseen.length > 0 && (
        <section className="mt-8">
          <h2 className="text-sm font-black text-muted-foreground">جزوه‌های کتابخانه با نسخهٔ تازه</h2>
          <ul className="mt-2" aria-label="تغییرات کتابخانه">
            {unseen.map((item) => (
              <LibraryRow key={item.id} item={item} onChanged={library.retry} />
            ))}
          </ul>
        </section>
      )}

      {versionNotifications.length === 0 && unseen.length === 0 && (
        <div className="mt-6">
          <EmptyBox
            title="تغییر تازه‌ای نیست"
            description="وقتی جزوه‌ای که بوکمارک کرده‌اید یا در کتابخانه‌تان هست نسخهٔ جدید بگیرد، اینجا نشان داده می‌شود."
            action={
              <a href="#/library" className="text-sm font-black text-primary underline decoration-2 underline-offset-4">
                رفتن به کتابخانه
              </a>
            }
          />
        </div>
      )}
    </div>
  );
}

/**
 * Save (library) and bookmark controls for a pamphlet page. Membership is read
 * from the two list endpoints once; opening a library pamphlet refreshes its
 * lastOpenedAt so the library and the updates list stay meaningful.
 */
export function PamphletSaveControls({ pamphletId }: { pamphletId: string }) {
  const user = useEduStore((s) => s.user);
  const { toast } = useToast();
  const [state, setState] = useState<{ inLibrary: boolean; bookmarked: boolean } | null>(null);
  const [busy, setBusy] = useState<"library" | "bookmark" | null>(null);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    void Promise.all([
      api<{ items: LibraryItem[] }>("/library"),
      api<{ items: BookmarkItem[] }>("/bookmarks"),
    ])
      .then(([library, bookmarks]) => {
        if (!alive) return;
        const inLibrary = library.items.some((item) => item.pamphletId === pamphletId);
        setState({ inLibrary, bookmarked: bookmarks.items.some((item) => item.pamphletId === pamphletId) });
        if (inLibrary) void api(`/library/${pamphletId}`, { method: "PATCH" }).catch(() => undefined);
      })
      .catch(() => {
        if (alive) setState({ inLibrary: false, bookmarked: false });
      });
    return () => {
      alive = false;
    };
  }, [user, pamphletId]);

  if (!user) return null;

  async function toggleLibrary() {
    if (!state || busy) return;
    setBusy("library");
    try {
      if (state.inLibrary) {
        await api(`/library/${pamphletId}`, { method: "DELETE" });
        toast({ title: "از کتابخانه حذف شد" });
      } else {
        await api("/library", { method: "POST", json: { pamphletId } });
        toast({ title: "به کتابخانه اضافه شد" });
      }
      setState({ ...state, inLibrary: !state.inLibrary });
    } catch (error) {
      toast({
        title: "عملیات ناموفق بود",
        description: error instanceof Error ? error.message : undefined,
        variant: "destructive",
      });
    } finally {
      setBusy(null);
    }
  }

  async function toggleBookmark() {
    if (!state || busy) return;
    setBusy("bookmark");
    try {
      if (state.bookmarked) {
        await api(`/bookmarks/${pamphletId}`, { method: "DELETE" });
        toast({ title: "بوکمارک حذف شد" });
      } else {
        await api("/bookmarks", { method: "POST", json: { pamphletId } });
        toast({ title: "بوکمارک شد", description: "اعلان نسخهٔ جدید برای بوکمارک‌شده‌ها می‌آید." });
      }
      setState({ ...state, bookmarked: !state.bookmarked });
    } catch (error) {
      toast({
        title: "عملیات ناموفق بود",
        description: error instanceof Error ? error.message : undefined,
        variant: "destructive",
      });
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <Button
        variant="outline"
        onClick={() => void toggleLibrary()}
        disabled={!state || busy !== null}
        aria-pressed={state?.inLibrary ?? false}
        className={cn(
          "h-11 border-2 font-black md:h-10",
          state?.inLibrary ? "border-edge bg-foreground text-background hover:bg-foreground/90" : "border-edge hover:bg-muted"
        )}
      >
        {busy === "library" ? (
          <Spinner />
        ) : state?.inLibrary ? (
          <BookMarked className="size-4" aria-hidden="true" />
        ) : (
          <BookMarked className="size-4 opacity-50" aria-hidden="true" />
        )}
        {state?.inLibrary ? "در کتابخانه" : "افزودن به کتابخانه"}
      </Button>
      <Button
        variant="outline"
        onClick={() => void toggleBookmark()}
        disabled={!state || busy !== null}
        aria-pressed={state?.bookmarked ?? false}
        aria-label={state?.bookmarked ? "حذف بوکمارک" : "بوکمارک کردن"}
        className={cn(
          "h-11 border-2 font-black md:h-10",
          state?.bookmarked ? "border-gold text-[#8a6a24] max-lg:text-[#E8C97A] hover:bg-gold/10" : "border-edge hover:bg-muted"
        )}
      >
        {busy === "bookmark" ? (
          <Spinner />
        ) : state?.bookmarked ? (
          <BookmarkCheck className="size-4" aria-hidden="true" />
        ) : (
          <Bookmark className="size-4" aria-hidden="true" />
        )}
        {state?.bookmarked ? "بوکمارک شده" : "بوکمارک"}
      </Button>
    </>
  );
}

/** Home strip: the continue-reading card plus recent library rows (D-003). */
export function HomeLibraryStrip() {
  const user = useEduStore((s) => s.user);
  const list = useFetch(() => api<{ items: LibraryItem[] }>("/library"), [user?.id], {
    enabled: !!user,
  });
  if (!user) return null;
  const items = list.data?.items ?? [];
  if (list.loading && !list.data) return null;
  const lastOpened = items.find((item) => item.lastOpenedAt && item.available);

  return (
    <section className="border-b-2 border-edge bg-card">
      <div className="mx-auto max-w-7xl px-4 py-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-xl font-black">کتابخانهٔ من</h2>
          <a href="#/library" className="text-sm font-bold text-primary underline decoration-2 underline-offset-4">
            همهٔ کتابخانه
          </a>
        </div>
        {lastOpened && (
          <a
            href={`#/pamphlet/${lastOpened.pamphletId}`}
            className="mt-4 flex items-center justify-between gap-4 border-2 border-edge bg-primary/5 p-4 transition-colors hover:bg-primary/10"
          >
            <span className="min-w-0">
              <span className="block text-xs font-bold text-muted-foreground">ادامهٔ خواندن</span>
              <span className="mt-1 block truncate font-black">{lastOpened.title}</span>
            </span>
            <span className="shrink-0">
              <VersionBadge version={lastOpened.versionNumber} />
            </span>
          </a>
        )}
        {items.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            هنوز چیزی در کتابخانه نیست — از صفحهٔ هر جزوه «افزودن به کتابخانه» را بزنید.
          </p>
        ) : (
          <ul className="mt-2" aria-label="آخرین جزوه‌های کتابخانه">
            {items.slice(0, 3).map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-3 border-b border-border py-2 last:border-b-0">
                <a href={`#/pamphlet/${item.pamphletId}`} className="min-w-0 flex-1 truncate text-sm font-bold hover:text-primary">
                  {item.title}
                </a>
                <VersionBadge version={item.versionNumber} unseen={item.unseen} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
