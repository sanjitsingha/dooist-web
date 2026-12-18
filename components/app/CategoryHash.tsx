import { Hash } from "lucide-react";

import { categoryHex, categoryInk, type CategoryColor } from "@/lib/categories";

/** A category's color, as a # before its name. `ink` is the deeper tone, as in a chip. */
export function CategoryHash({
  color,
  ink = false,
  small = false,
}: {
  color: CategoryColor;
  ink?: boolean;
  /** As small as the calendar icon in a todo's due date chip. */
  small?: boolean;
}) {
  return (
    <Hash
      aria-hidden="true"
      style={{ color: ink ? categoryInk(color) : categoryHex(color) }}
      strokeWidth={small ? 3 : 2.5}
      className={`shrink-0 ${small ? "size-2.5" : "size-4"}`}
    />
  );
}

const CHIP_SIZES = {
  /** Under a todo's title, beside its due date chip and the same size: 18px tall. */
  small: "gap-[3px] rounded-md px-1.5 py-px text-[11px] leading-4 font-medium",
  medium: "gap-1.5 rounded-lg px-2.5 py-1 text-sm font-semibold",
  /** Where it stands on its own, like a preview. */
  large: "gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-semibold",
} as const;

/**
 * A category as a chip, like a priority pill: a # and its name in its color, on a soft wash of the
 * color, with no border. Until it has a name, "Category name" stands in, grayed.
 */
export function CategoryChip({
  name,
  color,
  size = "medium",
}: {
  name: string;
  color: CategoryColor;
  size?: keyof typeof CHIP_SIZES;
}) {
  return (
    <span
      style={{ backgroundColor: `${categoryHex(color)}1f` }}
      className={`inline-flex max-w-full items-center ${CHIP_SIZES[size]}`}
    >
      <CategoryHash color={color} ink small={size === "small"} />
      <span
        style={name ? { color: categoryInk(color) } : undefined}
        className={`min-w-0 truncate ${name ? "" : "text-subtle"}`}
      >
        {name || "Category name"}
      </span>
    </span>
  );
}
