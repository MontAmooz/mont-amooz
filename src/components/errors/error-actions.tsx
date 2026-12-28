"use client";

// Small client helpers used by the server-rendered error screens.

import { useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { useEduStore } from "@/components/edu/store";

/** Reload the current document (retry for static 5xx / network screens). */
export function ReloadButton({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <button type="button" className={className} onClick={() => window.location.reload()}>
      {children}
    </button>
  );
}

/** Opens the global auth dialog from server-rendered error pages. */
export function OpenAuthButton({
  className,
  children,
  hint,
  pendingHash,
  rememberHash,
}: {
  className?: string;
  children: ReactNode;
  hint?: string;
  pendingHash?: string;
  /** SPA screens: resume on the hash route the visitor was trying to open. */
  rememberHash?: boolean;
}) {
  return (
    <button
      type="button"
      className={className}
      onClick={() =>
        useEduStore
          .getState()
          .openAuth(
            hint,
            pendingHash ?? (rememberHash ? window.location.hash || "#/" : undefined)
          )
      }
    >
      {children}
    </button>
  );
}

const noopSubscribe = () => () => {};

/**
 * Current path shown in a 404 reference strip. Read after mount so the
 * server-rendered markup never disagrees with the client on unmatched URLs.
 */
export function RequestPath() {
  const path = useSyncExternalStore(
    noopSubscribe,
    () => `${window.location.pathname}${window.location.search}`,
    () => null
  );

  return (
    <>
      <span>مسیر درخواست:</span>
      <span className="err-meta-value" dir="ltr">
        {path ?? "…"}
      </span>
    </>
  );
}

function subscribeHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

/** Current hash path for the SPA's unknown-route 404 screen. */
export function HashRequestPath() {
  const path = useSyncExternalStore(
    subscribeHash,
    () => window.location.hash || "#/",
    () => null
  );

  return (
    <>
      <span>مسیر درخواست:</span>
      <span className="err-meta-value" dir="ltr">
        {path ?? "…"}
      </span>
    </>
  );
}
