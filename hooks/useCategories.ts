"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  categoryNameKey,
  fromCategoryRows,
  parseCategories,
  parseTodoCategories,
  toCategoryRow,
  type Category,
} from "@/lib/categories";
import type { CategoryInsert, CategoryRow } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/client";

const SAVE_FAILED = "Couldn’t save that category. Check your connection and try again.";
/** Todo ids per request when putting todos in a category, to keep the URL short. */
const TODOS_PER_UPDATE = 100;
const EMPTY: readonly Category[] = [];

type Result = { error: unknown };

async function fetchCategories(userId: string): Promise<CategoryRow[]> {
  const { data, error } = await createClient()
    .from("categories")
    .select("*")
    .eq("user_id", userId)
    .is("deleted_at", null)
    .order("created_at");
  if (error) throw error;
  return data;
}

/** Where this browser kept categories, and which todo was in which, before they were in the account. */
function browserKeys(userId: string) {
  return {
    categories: `dooist.categories.${userId}`,
    links: `dooist.todoCategories.${userId}`,
  };
}

function readSaved(key: string): unknown {
  try {
    const saved = localStorage.getItem(key);
    return saved === null ? undefined : JSON.parse(saved);
  } catch {
    // Unreadable: nothing to bring over.
    return undefined;
  }
}

/**
 * Brings the categories this browser kept, from before they were in the account, into it, and
 * puts todos back in them. A category named like one the account has already (made on the phone,
 * say) becomes that one. A todo already in a category stays in it. True when anything changed.
 */
async function moveBrowserCategories(userId: string): Promise<boolean> {
  const keys = browserKeys(userId);
  let present = false;
  try {
    present = localStorage.getItem(keys.categories) !== null || localStorage.getItem(keys.links) !== null;
  } catch {
    // Storage blocked: there's nothing it can hold.
  }
  if (!present) return false;

  const kept = parseCategories(readSaved(keys.categories));
  const links = parseTodoCategories(readSaved(keys.links));
  const supabase = createClient();

  const existing = await fetchCategories(userId);
  const ids = new Set(existing.map((row) => row.id));
  const byName = new Map(existing.map((row) => [categoryNameKey(row.name), row.id]));
  /** Each kept category's id in the account. */
  const accountId = new Map<string, string>();
  const added: CategoryInsert[] = [];
  for (const category of kept) {
    const key = categoryNameKey(category.name);
    const match = ids.has(category.id) ? category.id : byName.get(key);
    if (match) {
      accountId.set(category.id, match);
      continue;
    }
    accountId.set(category.id, category.id);
    byName.set(key, category.id);
    added.push(toCategoryRow(category, userId));
  }
  if (added.length > 0) {
    // Another tab may be bringing the same ones over: whichever gets there second changes nothing.
    const { error } = await supabase
      .from("categories")
      .upsert(added, { onConflict: "user_id,id", ignoreDuplicates: true });
    if (error) throw error;
  }

  const todosIn = new Map<string, string[]>();
  for (const [todoId, keptId] of Object.entries(links)) {
    const categoryId = accountId.get(keptId);
    // Its category was deleted here: it's in none.
    if (!categoryId) continue;
    todosIn.set(categoryId, [...(todosIn.get(categoryId) ?? []), todoId]);
  }
  for (const [categoryId, todoIds] of todosIn) {
    for (let start = 0; start < todoIds.length; start += TODOS_PER_UPDATE) {
      const { error } = await supabase
        .from("todos")
        .update({ category_id: categoryId })
        .eq("user_id", userId)
        .in("id", todoIds.slice(start, start + TODOS_PER_UPDATE))
        .is("category_id", null);
      if (error) throw error;
    }
  }

  try {
    localStorage.removeItem(keys.categories);
    localStorage.removeItem(keys.links);
  } catch {
    // Left for next time, when bringing them over again changes nothing.
  }
  return added.length > 0 || todosIn.size > 0;
}

/**
 * The account's categories, oldest first, shared with the Android app. Changes show at once and
 * are sent in order; if one fails, the list goes back to what the account holds. Coming back to
 * the tab reloads, to pick up changes made on the phone.
 *
 * The first load brings over categories this browser kept before they were in the account, then
 * calls `onMoved` if that put todos in categories, so the todos can be loaded again.
 */
export function useCategories(userId: string, onMoved?: () => void) {
  const [categories, setCategories] = useState<readonly Category[]>(EMPTY);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [saveError, setSaveError] = useState<string | null>(null);

  const queue = useRef<Promise<void>>(Promise.resolve());
  const unsent = useRef(0);
  const writesStarted = useRef(0);
  const anyFailed = useRef(false);
  const onMovedRef = useRef(onMoved);
  useEffect(() => {
    onMovedRef.current = onMoved;
  }, [onMoved]);

  const load = useCallback(async () => {
    const writesAtStart = writesStarted.current;
    try {
      const rows = await fetchCategories(userId);
      // A change was made while this loaded: once it's sent, it loads again.
      if (unsent.current > 0 || writesStarted.current !== writesAtStart) return;
      setCategories(fromCategoryRows(rows));
      setStatus("ready");
    } catch {
      // A failed background reload keeps what's on screen.
      setStatus((current) => (current === "ready" ? current : "error"));
    }
  }, [userId]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        if (await moveBrowserCategories(userId)) onMovedRef.current?.();
      } catch {
        // Tried again on the next visit; until then, what's in the account shows.
      }
      if (active) void load();
    })();
    const reload = () => {
      if (document.visibilityState === "visible") void load();
    };
    window.addEventListener("focus", reload);
    document.addEventListener("visibilitychange", reload);
    return () => {
      active = false;
      window.removeEventListener("focus", reload);
      document.removeEventListener("visibilitychange", reload);
    };
  }, [userId, load]);

  const write = useCallback(
    (show: (current: readonly Category[]) => readonly Category[], send: () => PromiseLike<Result>) => {
      writesStarted.current += 1;
      unsent.current += 1;
      setSaveError(null);
      setCategories(show);

      queue.current = queue.current.then(async () => {
        try {
          const { error } = await send();
          if (error) anyFailed.current = true;
        } catch {
          anyFailed.current = true;
        }
        unsent.current -= 1;
        if (unsent.current > 0) return;
        if (anyFailed.current) {
          anyFailed.current = false;
          setSaveError(SAVE_FAILED);
        }
        // What the account holds now, which also undoes a change that failed.
        await load();
      });
    },
    [load],
  );

  const addCategory = useCallback(
    (category: Pick<Category, "name" | "description" | "color">) => {
      const created: Category = {
        ...category,
        name: category.name.trim(),
        description: category.description.trim(),
        id: crypto.randomUUID(),
        createdAt: Date.now(),
      };
      write(
        (current) => [...current, created],
        () => createClient().from("categories").insert(toCategoryRow(created, userId)),
      );
    },
    [userId, write],
  );

  const updateCategory = useCallback(
    (id: string, changes: Pick<Category, "name" | "description" | "color">) => {
      const { name, description, color } = toCategoryRow(
        { ...changes, id, createdAt: Date.now() },
        userId,
      );
      write(
        (current) =>
          current.map((category) =>
            category.id === id ? { ...category, name, description, color: changes.color } : category,
          ),
        () =>
          createClient()
            .from("categories")
            .update({ name, description, color })
            .eq("user_id", userId)
            .eq("id", id),
      );
    },
    [userId, write],
  );

  /**
   * Marks it deleted in the account, so the phone sees it go too. Its todos stay where they are,
   * in no category.
   */
  const removeCategory = useCallback(
    (id: string) => {
      write(
        (current) => current.filter((category) => category.id !== id),
        () =>
          createClient()
            .from("categories")
            .update({ deleted_at: new Date().toISOString() })
            .eq("user_id", userId)
            .eq("id", id),
      );
    },
    [userId, write],
  );

  const clearSaveError = useCallback(() => setSaveError(null), []);

  return {
    categories,
    status,
    saveError,
    clearSaveError,
    addCategory,
    updateCategory,
    removeCategory,
  };
}
