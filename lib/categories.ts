import type { CategoryInsert, CategoryRow } from "@/lib/database.types";

/** The colors a category can have, in mid tones. The values are what's saved, so keep them. */
export const CATEGORY_COLORS = [
  { value: "orange", label: "Orange", hex: "#fc5c2c" },
  { value: "red", label: "Red", hex: "#e11d48" },
  { value: "amber", label: "Amber", hex: "#d97706" },
  { value: "green", label: "Green", hex: "#16a34a" },
  { value: "teal", label: "Teal", hex: "#0d9488" },
  { value: "blue", label: "Blue", hex: "#2563eb" },
  { value: "purple", label: "Purple", hex: "#9333ea" },
  { value: "pink", label: "Pink", hex: "#db2777" },
  { value: "gray", label: "Gray", hex: "#64748b" },
] as const satisfies readonly { value: string; label: string; hex: string }[];

export type CategoryPresetColor = (typeof CATEGORY_COLORS)[number]["value"];

/** A preset's name, or a custom color as #rrggbb. */
export type CategoryColor = CategoryPresetColor | `#${string}`;

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/** Presets since taken out, so a category saved with one keeps its color, as a custom one. */
const RETIRED_COLORS: Record<string, `#${string}`> = { indigo: "#4f46e5" };

export function isCustomColor(color: CategoryColor): color is `#${string}` {
  return color.startsWith("#");
}

export type Category = {
  id: string;
  name: string;
  /** What the category is for, if the person said. Empty when they didn't. */
  description: string;
  color: CategoryColor;
  createdAt: number;
};

export const MAX_CATEGORY_NAME_LENGTH = 30;
export const MAX_CATEGORY_DESCRIPTION_LENGTH = 200;

export function categoryHex(value: CategoryColor): string {
  if (isCustomColor(value)) return HEX_COLOR.test(value) ? value : CATEGORY_COLORS[0].hex;
  return (CATEGORY_COLORS.find((option) => option.value === value) ?? CATEGORY_COLORS[0]).hex;
}

/**
 * A category's color for text on a soft wash of itself, like a priority pill's: mixed 30% of the
 * way to the theme's text color, so deeper in light and lighter in dark. Every preset reads at
 * 4.5:1 or better that way, in both themes.
 */
export function categoryInk(value: CategoryColor): string {
  return `color-mix(in srgb, ${categoryHex(value)} 70%, var(--c-text))`;
}

/** A color's relative luminance, as WCAG works it out. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * What to draw on a color, like a check mark: white, as on every preset, unless the color is too
 * light for white to stand out (under 3:1), as a custom color can be.
 */
export function colorOnColor(hex: string): string {
  return 1.05 / (luminance(hex) + 0.05) >= 3 ? "#ffffff" : "#171717";
}

/** Text in the characters a person sees, so an emoji like 👨‍👩‍👧 is one, not eight. */
function characters(text: string): string[] {
  return [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)].map(
    ({ segment }) => segment,
  );
}

/** A name typed or pasted, cut to the limit without breaking an emoji in two. */
export function clipCategoryName(text: string): string {
  const all = characters(text);
  return all.length > MAX_CATEGORY_NAME_LENGTH
    ? all.slice(0, MAX_CATEGORY_NAME_LENGTH).join("")
    : text;
}

/** What's wrong with a new category's name, or null when it can be used. */
export function categoryNameProblem(name: string, existing: readonly Category[]): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Give the category a name.";
  if (characters(trimmed).length > MAX_CATEGORY_NAME_LENGTH) {
    return `Keep the name to ${MAX_CATEGORY_NAME_LENGTH} characters or fewer.`;
  }
  const lower = trimmed.toLocaleLowerCase();
  if (existing.some((category) => category.name.toLocaleLowerCase() === lower)) {
    return `You already have a category named “${trimmed}”.`;
  }
  return null;
}

/** Saved links from todo ids to category ids, leaving out anything that isn't one. */
export function parseTodoCategories(saved: unknown): Record<string, string> {
  if (typeof saved !== "object" || saved === null || Array.isArray(saved)) return {};
  return Object.fromEntries(
    Object.entries(saved).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
}

/** Saved categories, leaving out anything that isn't one, such as a value from an older version. */
export function parseCategories(saved: unknown): Category[] {
  if (!Array.isArray(saved)) return [];
  return saved.flatMap((item): Category[] => {
    if (typeof item !== "object" || item === null) return [];
    const { id, name, description, color, createdAt } = item as Record<string, unknown>;
    if (typeof id !== "string" || typeof name !== "string" || !name.trim()) return [];
    return [
      {
        id,
        name,
        // Categories saved before descriptions came in have none.
        description: typeof description === "string" ? description : "",
        color:
          typeof color === "string" && HEX_COLOR.test(color)
            ? (color.toLowerCase() as `#${string}`)
            : CATEGORY_COLORS.some((option) => option.value === color)
              ? (color as CategoryPresetColor)
              : typeof color === "string" && Object.hasOwn(RETIRED_COLORS, color)
                ? RETIRED_COLORS[color]
                : "orange",
        createdAt: typeof createdAt === "number" ? createdAt : 0,
      },
    ];
  });
}

/** The account's categories, as the apps show them: oldest first, any odd color made safe. */
export function fromCategoryRows(rows: readonly CategoryRow[]): Category[] {
  return parseCategories(
    rows.map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description,
      color: row.color,
      createdAt: Date.parse(row.created_at),
    })),
  ).sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
}

/** A category as the account keeps it, cut to what the database takes. */
export function toCategoryRow(category: Category, userId: string): CategoryInsert {
  return {
    id: category.id,
    user_id: userId,
    name: category.name.trim(),
    // By code point, as the database counts, so an emoji isn't cut in two.
    description: [...category.description.trim()].slice(0, MAX_CATEGORY_DESCRIPTION_LENGTH).join(""),
    color: category.color,
    created_at: new Date(category.createdAt > 0 ? category.createdAt : Date.now()).toISOString(),
    deleted_at: null,
  };
}

/** For matching categories by name, the way a name is checked for being taken. */
export function categoryNameKey(name: string): string {
  return name.trim().toLocaleLowerCase();
}
