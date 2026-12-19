"use client";

import { CategoryHash } from "@/components/app/CategoryHash";
import { FilterCheckbox, FilterDropdown } from "@/components/reporting/FilterDropdown";
import type { Category } from "@/lib/categories";

/** Stands for the todos in no category. Every category id has a dash in it, so it can't be one. */
export const NO_CATEGORY = "none";
const NO_CATEGORY_LABEL = "No category";

/**
 * What the filter lets through: the ticked categories' ids, to match todos against, and their
 * names. Null lets every todo through: nothing ticked, or everything. A category deleted since it
 * was ticked drops out.
 */
export function categoryChoice(
  selected: readonly string[],
  categories: readonly Category[],
): { ids: ReadonlySet<string>; names: string[] } | null {
  const none = selected.includes(NO_CATEGORY);
  const chosen = categories.filter(({ id }) => selected.includes(id));
  const count = chosen.length + (none ? 1 : 0);
  if (count === 0 || count === categories.length + 1) return null;
  return {
    ids: new Set([...(none ? [NO_CATEGORY] : []), ...chosen.map(({ id }) => id)]),
    names: [...(none ? [NO_CATEGORY_LABEL] : []), ...chosen.map(({ name }) => name)],
  };
}

/** Which categories to report on: a dropdown of checkboxes. Nothing ticked means all of them. */
export function ReportCategoryFilter({
  categories,
  selected,
  onChange,
}: {
  categories: readonly Category[];
  selected: readonly string[];
  onChange: (selected: readonly string[]) => void;
}) {
  const choice = categoryChoice(selected, categories);
  const summary = !choice
    ? "All Categories"
    : choice.names.length === 1
      ? choice.names[0]
      : `${choice.names.length} selected`;

  const toggle = (id: string) =>
    onChange(selected.includes(id) ? selected.filter((value) => value !== id) : [...selected, id]);

  return (
    <FilterDropdown
      label="Categories to report on"
      summary={summary}
      widthClass="w-44"
      menuWidth={240}
    >
      {() => (
        <>
          <FilterCheckbox
            checked={selected.includes(NO_CATEGORY)}
            onChange={() => toggle(NO_CATEGORY)}
          >
            <span aria-hidden="true" className="ml-0.5 size-4 shrink-0" />
            <span className="text-muted">{NO_CATEGORY_LABEL}</span>
          </FilterCheckbox>
          {categories.map(({ id, name, color }) => (
            <FilterCheckbox key={id} checked={selected.includes(id)} onChange={() => toggle(id)}>
              <span className="ml-0.5 flex shrink-0">
                <CategoryHash color={color} />
              </span>
              <span className="min-w-0 truncate">{name}</span>
            </FilterCheckbox>
          ))}
        </>
      )}
    </FilterDropdown>
  );
}
