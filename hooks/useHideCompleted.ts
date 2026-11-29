"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

const STORAGE_KEY = "dooist.hideCompleted";
const LEGACY_STORAGE_PREFIX = "dooist.hideCompletedTodos.";
const listeners = new Set<() => void>();
let remembered: boolean | null = null;

function read(userId: string): boolean {
  if (remembered === null) {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      remembered =
        saved === null
          ? localStorage.getItem(`${LEGACY_STORAGE_PREFIX}${userId}`) === "true"
          : saved === "true";
    } catch {
      remembered = false;
    }
  }
  return remembered;
}

function change(hidden: boolean) {
  remembered = hidden;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  // Another tab changed it.
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) change(event.newValue === "true");
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** Whether Today leaves out the todos already done. Off until it's turned on, in this browser. */
export function useHideCompleted(userId: string) {
  const getSnapshot = useCallback(() => read(userId), [userId]);
  const hideCompleted = useSyncExternalStore(subscribe, getSnapshot, () => false);

  useEffect(() => {
    try {
      if (localStorage.getItem(STORAGE_KEY) !== null) return;
      const legacy = localStorage.getItem(`${LEGACY_STORAGE_PREFIX}${userId}`);
      if (legacy === null) return;
      localStorage.setItem(STORAGE_KEY, legacy);
      change(legacy === "true");
    } catch {
      // Private browsing can refuse storage. The preference remains available for this page.
    }
  }, [userId]);

  const setHideCompleted = useCallback((hidden: boolean) => {
    try {
      localStorage.setItem(STORAGE_KEY, String(hidden));
    } catch {
      // Private browsing can refuse storage. It still works until the page is reloaded.
    }
    change(hidden);
  }, []);

  return { hideCompleted, setHideCompleted };
}
