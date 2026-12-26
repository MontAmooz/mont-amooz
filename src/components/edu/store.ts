"use client";

// مُنت‌آموز — global client state (zustand): session user + auth dialog
// + notification unread count (P11, 30s polling).

import { create } from "zustand";
import { api } from "@/lib/client";
import type { PublicUser } from "@/lib/types";

interface EduState {
  user: PublicUser | null;
  /** True once the initial /auth/me check has resolved (avoid auth-flashes). */
  sessionLoaded: boolean;
  authOpen: boolean;
  /** Optional Persian hint shown inside the auth dialog (why login is needed). */
  authHint: string | null;
  /** P92.6 — hash the user wanted before the auth wall (e.g. «#/create»); resumed after login. */
  pendingHash: string | null;
  /** P11 — unread notification count (polled every 30s while logged in). */
  unreadNotifications: number;
  refreshNotifications: () => Promise<void>;
  setUser: (user: PublicUser | null) => void;
  markSessionLoaded: () => void;
  openAuth: (hint?: string, pendingHash?: string) => void;
  setPendingHash: (hash: string | null) => void;
  closeAuth: () => void;
}

export const useEduStore = create<EduState>((set, get) => ({
  user: null,
  sessionLoaded: false,
  authOpen: false,
  authHint: null,
  pendingHash: null,
  unreadNotifications: 0,
  refreshNotifications: async () => {
    if (!get().user) return;
    try {
      const { count } = await api<{ count: number }>("/notifications/unread-count");
      set({ unreadNotifications: count });
    } catch {
      // polling is best-effort; never surface errors to the user
    }
  },
  setUser: (user) => set({ user, sessionLoaded: true }),
  markSessionLoaded: () => set({ sessionLoaded: true }),
  openAuth: (hint, pendingHash) =>
    set({ authOpen: true, authHint: hint ?? null, pendingHash: pendingHash ?? null }),
  setPendingHash: (pendingHash) => set({ pendingHash }),
  closeAuth: () => set({ authOpen: false, authHint: null, pendingHash: null }),
}));

/** Fetch the current session (called once on app mount; anonymous → 200 { user: null }). */
export async function refreshSession(): Promise<void> {
  try {
    const { user } = await api<{ user: PublicUser | null }>("/auth/me");
    useEduStore.getState().setUser(user ?? null);
  } catch {
    useEduStore.getState().setUser(null);
  }
}
