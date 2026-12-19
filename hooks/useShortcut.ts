"use client";

import { useEffect } from "react";

type Shortcut = {
  /** `KeyboardEvent.key`, lowercase. */
  key: string;
  /** As shown on screen. */
  label: string;
  /** For `aria-keyshortcuts`. */
  aria: string;
};

/**
 * Ctrl and a letter. No browser uses Ctrl+Y. Ctrl+P and Ctrl+S take the place of the browser's
 * Print and Save page, which a list of todos has no use for.
 */
export const SHORTCUTS = {
  addTodo: { key: "y", label: "Ctrl+Y", aria: "Control+Y" },
  profile: { key: "p", label: "Ctrl+P", aria: "Control+P" },
  settings: { key: "s", label: "Ctrl+S", aria: "Control+S" },
} as const satisfies Record<string, Shortcut>;

/** Runs `onPress` on the shortcut, unless the person is typing or a modal is open. */
export function useShortcut(shortcut: Shortcut, onPress: () => void) {
  const { key } = shortcut;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== key) return;
      // With Shift they're other browser shortcuts, like Ctrl+Shift+P for a private window.
      if (!event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (event.repeat || event.isComposing || event.defaultPrevented) return;
      const { target } = event;
      // In a text box, the browser's own shortcuts stay, like Ctrl+Y for redo.
      if (
        target instanceof Element &&
        target.closest("input, textarea, select, [contenteditable]")
      ) {
        return;
      }
      if (document.querySelector("dialog[open]")) return;
      event.preventDefault();
      onPress();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [key, onPress]);
}
