"use client";

import { useCallback, useSyncExternalStore } from "react";

export type DefaultTab = "overview" | "today";

const STORAGE_PREFIX = "dooist.defaultTab.";
const listeners = new Set<() => void>();
const remembered = new Map<string, DefaultTab>();

function storageKey(userId: string): string {
  return `${STORAGE_PREFIX}${userId}`;
}

export function readDefaultTab(userId: string): DefaultTab {
  const key = storageKey(userId);
  const cached = remembered.get(key);
  if (cached) return cached;
  try {
    return localStorage.getItem(key) === "overview" ? "overview" : "today";
  } catch {
    return "today";
  }
}

function subscribe(key: string, listener: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== key) return;
    remembered.delete(key);
    listener();
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** Which page opens when Dooist first opens, remembered in this browser per account. */
export function useDefaultTab(userId: string) {
  const key = storageKey(userId);
  const subscribeToKey = useCallback((listener: () => void) => subscribe(key, listener), [key]);
  const getSnapshot = useCallback(() => readDefaultTab(userId), [userId]);
  const defaultTab = useSyncExternalStore(subscribeToKey, getSnapshot, () => "today" as const);

  const setDefaultTab = useCallback(
    (tab: DefaultTab) => {
      remembered.set(key, tab);
      try {
        localStorage.setItem(key, tab);
      } catch {
        // Private browsing can block storage. The preference still works until the page reloads.
      }
      listeners.forEach((listener) => listener());
    },
    [key],
  );

  return { defaultTab, setDefaultTab };
}
