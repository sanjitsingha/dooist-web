"use client";

import { useCallback, useSyncExternalStore } from "react";

import { parseCategories, parseTodoCategories, type Category } from "@/lib/categories";

/**
 * A value kept in this browser's storage, per account, that every hook using it sees change at
 * once, other tabs included.
 */
function browserStore<T>(prefix: string, parse: (saved: unknown) => T, empty: T) {
  const listeners = new Set<() => void>();
  /** The parsed value per storage key, so each read hands back the same one until it changes. */
  const remembered = new Map<string, T>();

  const read = (key: string): T => {
    if (remembered.has(key)) return remembered.get(key) as T;
    let value = empty;
    try {
      const saved = localStorage.getItem(key);
      if (saved !== null) value = parse(JSON.parse(saved));
    } catch {
      // Unreadable or blocked storage: nothing saved, rather than a broken page.
    }
    remembered.set(key, value);
    return value;
  };

  const subscribe = (key: string, listener: () => void) => {
    // Another tab changed it.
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
  };

  const save = (key: string, next: T) => {
    remembered.set(key, next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Private browsing can block storage. It still shows until the page reloads.
    }
    listeners.forEach((listener) => listener());
  };

  /** The value for `userId`, and a way to read it fresh, inside an update. */
  const useValue = (userId: string) => {
    const key = `${prefix}${userId}`;
    const subscribeToKey = useCallback((listener: () => void) => subscribe(key, listener), [key]);
    const getSnapshot = useCallback(() => read(key), [key]);
    const value = useSyncExternalStore(subscribeToKey, getSnapshot, () => empty);
    return { key, value };
  };

  return { read, save, useValue };
}

const EMPTY_CATEGORIES: readonly Category[] = [];
const categoryStore = browserStore("dooist.categories.", parseCategories, EMPTY_CATEGORIES);

const EMPTY_LINKS: Readonly<Record<string, string>> = {};
const linkStore = browserStore("dooist.todoCategories.", parseTodoCategories, EMPTY_LINKS);

/**
 * The account's categories, oldest first. Kept in this browser for now, per account, until they
 * have a place in the account itself.
 */
export function useCategories(userId: string) {
  const { key, value: categories } = categoryStore.useValue(userId);

  const addCategory = useCallback(
    (category: Omit<Category, "id" | "createdAt">) => {
      categoryStore.save(key, [
        ...categoryStore.read(key),
        {
          ...category,
          name: category.name.trim(),
          description: category.description.trim(),
          id: crypto.randomUUID(),
          createdAt: Date.now(),
        },
      ]);
    },
    [key],
  );

  const updateCategory = useCallback(
    (id: string, changes: Pick<Category, "name" | "description" | "color">) => {
      categoryStore.save(
        key,
        categoryStore.read(key).map((category) =>
          category.id === id
            ? {
                ...category,
                ...changes,
                name: changes.name.trim(),
                description: changes.description.trim(),
              }
            : category,
        ),
      );
    },
    [key],
  );

  const removeCategory = useCallback(
    (id: string) =>
      categoryStore.save(
        key,
        categoryStore.read(key).filter((category) => category.id !== id),
      ),
    [key],
  );

  return { categories, addCategory, updateCategory, removeCategory };
}

/**
 * Which category each todo is in, by todo id, kept in this browser like the categories. A todo
 * whose category was deleted is in none.
 */
export function useTodoCategories(userId: string) {
  const { key, value: todoCategories } = linkStore.useValue(userId);

  const setTodoCategory = useCallback(
    (todoId: string, categoryId: string | null) => {
      const next = { ...linkStore.read(key) };
      if (categoryId) next[todoId] = categoryId;
      else delete next[todoId];
      linkStore.save(key, next);
    },
    [key],
  );

  return { todoCategories, setTodoCategory };
}
