"use client";

import {
  Bell,
  Calendar,
  Check,
  ChevronDown,
  Flag,
  Hash,
  Hourglass,
  Undo2,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  type ToggleEvent,
} from "react";

import { useApp } from "@/components/app/AppShell";
import { CategoryChip, CategoryHash } from "@/components/app/CategoryHash";
import { OverflowMenu } from "@/components/app/OverflowMenu";
import { DatePickerSheet } from "@/components/home/DatePickerSheet";
import { Sheet } from "@/components/home/Sheet";
import { TimeSelector } from "@/components/home/TimeSelector";
import { useNow } from "@/hooks/useNow";
import type { Category } from "@/lib/categories";
import {
  MINUTES_PER_DAY,
  addDays,
  earliestReminderMinute,
  formatDueDateTime,
  formatDuration,
  formatLongDate,
  formatTime,
  fromDateKey,
  toDateKey,
  type DateKey,
  type TimeKey,
} from "@/lib/dates";
import {
  PRIORITIES,
  type NewTodo,
  type Priority,
  type Todo,
  type TodoChanges,
} from "@/lib/todos";

const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240];
const CONTROL =
  "h-9 rounded-lg border-[1.5px] border-transparent bg-field px-2.5 text-sm font-medium text-text outline-none transition-colors focus:border-primary focus:bg-surface";
/** A date or time value that opens its picker modal. */
const PICKER_BUTTON = `${CONTROL} inline-flex cursor-pointer items-center gap-1.5 hover:bg-line focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink`;
/** The name and description read as plain text, with no box or outline, like the Android app. */
const TEXT_FIELD = "block w-full resize-none bg-transparent outline-none field-sizing-content";
const MAIN_BUTTON =
  "mt-3 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-base font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-default disabled:opacity-40";

const cleanTitle = (text: string) => text.replace(/\s*\n\s*/g, " ").trim();

/** What's wrong with the picked date and reminder, the same rules as the Android sheets. */
function scheduleProblem(
  date: DateKey,
  reminder: string,
  today: DateKey,
  checks: { date: boolean; reminder: boolean },
): string | null {
  if (!date) return "Pick a due date.";
  if (checks.date && date < today) return "Pick today or a later day.";
  if (checks.reminder && reminder) {
    const [hours, minutes] = reminder.split(":").map(Number);
    const at = fromDateKey(date);
    at.setHours(hours, minutes, 0, 0);
    if (at.getTime() <= Date.now()) return "Pick a reminder time that’s still ahead.";
  }
  return null;
}

function Row({
  icon: Icon,
  iconClass = "text-ink",
  label,
  htmlFor,
  children,
}: {
  icon: LucideIcon;
  iconClass?: string;
  label: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-[52px] items-center justify-between gap-3">
      <label htmlFor={htmlFor} className="flex items-center gap-2.5 text-base text-text">
        <Icon aria-hidden="true" className={`size-5 ${iconClass}`} />
        {label}
      </label>
      <div className="flex min-w-0 items-center gap-1">{children}</div>
    </div>
  );
}

/** The time control under a reminder. Times already passed on its day can't be picked. */
function ReminderTime({
  value,
  reminderDate,
  onChange,
}: {
  value: string;
  reminderDate: DateKey;
  onChange: (value: string) => void;
}) {
  const now = useNow();
  const earliest = earliestReminderMinute(reminderDate, now);
  if (earliest >= MINUTES_PER_DAY) {
    return (
      <p className="px-2 pb-2 text-sm leading-5 text-muted">
        This day is over. Pick a later due date to set a reminder.
      </p>
    );
  }
  return <TimeSelector value={value} earliest={earliest} onChange={onChange} />;
}

/** A reminder that opens its time control right under it, with a clear button once it's set. */
function TimeRow({
  icon,
  label,
  value,
  reminderDate,
  onChange,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  /** The day the reminder is on. */
  reminderDate: DateKey;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  return (
    <div>
      <Row icon={icon} label={label} htmlFor={id}>
        {value ? (
          <button
            type="button"
            onClick={() => {
              onChange("");
              setOpen(false);
            }}
            aria-label={`Remove ${label.toLowerCase()}`}
            className="flex size-8 cursor-pointer items-center justify-center rounded-lg text-muted transition-colors hover:bg-field hover:text-ink focus-visible:outline-2 focus-visible:outline-ink"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        ) : null}
        <button
          id={id}
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={`${label}: ${value ? formatTime(value) : "not set"}`}
          onClick={() => setOpen((current) => !current)}
          className={PICKER_BUTTON}
        >
          <span className={value ? "" : "text-muted"}>{value ? formatTime(value) : "Add"}</span>
          <ChevronDown
            aria-hidden="true"
            className={`size-3.5 text-muted transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>
      </Row>
      <div id={panelId} className="-mx-2">
        {open ? (
          <ReminderTime value={value} reminderDate={reminderDate} onChange={onChange} />
        ) : null}
      </div>
    </div>
  );
}

/** The due date and optional time, which open the date modal. */
function DateRow({
  value,
  time,
  today,
  onChange,
}: {
  value: DateKey;
  time: string;
  today: DateKey;
  onChange: (date: DateKey, time: string) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <Row icon={Calendar} label="Due date" htmlFor={id}>
      <button
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-label={`Due date: ${formatLongDate(value)}${time ? `, ${formatTime(time)}` : ""}`}
        onClick={() => setOpen(true)}
        className={PICKER_BUTTON}
      >
        {formatDueDateTime(value, time || undefined, fromDateKey(today))}
        <ChevronDown aria-hidden="true" className="size-3.5 text-muted" />
      </button>
      {open ? (
        <DatePickerSheet
          value={value}
          time={time}
          today={today}
          onSave={(date, nextTime) => {
            onChange(date, nextTime);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </Row>
  );
}

/** How long a todo takes. A length set on the phone stays, even if it isn't one of these. */
function DurationRow({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const id = useId();
  const current = Number(value);
  const options =
    value && !DURATIONS.includes(current)
      ? [...DURATIONS, current].sort((a, b) => a - b)
      : DURATIONS;
  return (
    <Row icon={Hourglass} label="Duration" htmlFor={id}>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={`${CONTROL} cursor-pointer`}
      >
        <option value="">None</option>
        {options.map((minutes) => (
          <option key={minutes} value={minutes}>
            {formatDuration(minutes)}
          </option>
        ))}
      </select>
    </Row>
  );
}

const CATEGORY_MENU_WIDTH = 240;
const CATEGORY_ITEM_HEIGHT = 44;
/** The menu's padding and border, top and bottom together. */
const CATEGORY_MENU_CHROME = 14;
/** Six and a half items, so a longer list shows it scrolls. */
const CATEGORY_MENU_MAX_HEIGHT = 6.5 * CATEGORY_ITEM_HEIGHT + CATEGORY_MENU_CHROME;
const MENU_GAP = 4;
const SCREEN_MARGIN = 16;

/**
 * The picked category, a # in its color and its name, opening a menu of None and every category
 * the same way, under the button and lined up with its right edge (above it when there isn't room
 * below). A browser popover, like the ⋮ menu, so the sheet's edges don't cut it off.
 */
function CategoryPicker({
  id,
  categories,
  value,
  onChange,
}: {
  id: string;
  categories: readonly Category[];
  value: string;
  onChange: (value: string) => void;
}) {
  const menuId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const chosen = categories.find((category) => category.id === value);

  // Placed once on opening, so moving the page away from it closes it. Scrolling the menu doesn't.
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event.target instanceof Node && menu.current?.contains(event.target)) return;
      menu.current?.hidePopover();
    };
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [open]);

  const place = (event: ToggleEvent<HTMLDivElement>) => {
    if (event.newState !== "open" || !trigger.current) return;
    const box = trigger.current.getBoundingClientRect();
    const height = Math.min(
      (categories.length + 1) * CATEGORY_ITEM_HEIGHT + CATEGORY_MENU_CHROME,
      CATEGORY_MENU_MAX_HEIGHT,
    );
    const width = Math.min(CATEGORY_MENU_WIDTH, window.innerWidth - 2 * SCREEN_MARGIN);
    const opensUp =
      box.bottom + MENU_GAP + height > window.innerHeight - SCREEN_MARGIN &&
      box.top - MENU_GAP - height >= SCREEN_MARGIN;
    const { style } = event.currentTarget;
    style.width = `${width}px`;
    style.maxHeight = `${height}px`;
    style.left = `${Math.max(SCREEN_MARGIN, box.right - width)}px`;
    style.top = `${opensUp ? box.top - MENU_GAP - height : box.bottom + MENU_GAP}px`;
  };

  const pick = (next: string) => {
    menu.current?.hidePopover();
    onChange(next);
    trigger.current?.focus();
  };

  const options = [
    { id: "", name: "None", category: null },
    ...categories.map((category) => ({ id: category.id, name: category.name, category })),
  ];

  return (
    <>
      <button
        ref={trigger}
        id={id}
        type="button"
        popoverTarget={menuId}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`Category: ${chosen?.name ?? "None"}`}
        className={`${PICKER_BUTTON} max-w-48 min-w-0`}
      >
        {chosen ? <CategoryHash color={chosen.color} /> : null}
        <span className={`min-w-0 truncate ${chosen ? "" : "text-muted"}`}>
          {chosen?.name ?? "None"}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`size-3.5 shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      <div
        ref={menu}
        id={menuId}
        popover="auto"
        role="listbox"
        aria-label="Category"
        onBeforeToggle={place}
        onToggle={(event) => setOpen(event.newState === "open")}
        className="fixed inset-auto m-0 overflow-y-auto rounded-xl border border-line bg-surface py-1.5 text-text shadow-lg"
      >
        {options.map((option) => {
          const selected = option.id === (chosen?.id ?? "");
          return (
            <button
              key={option.id || "none"}
              type="button"
              role="option"
              aria-selected={selected}
              onClick={() => pick(option.id)}
              className="flex h-11 w-full cursor-pointer items-center gap-2.5 px-4 text-left text-[15px] text-text transition-colors hover:bg-field focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink"
            >
              {option.category ? (
                <CategoryHash color={option.category.color} />
              ) : (
                <span aria-hidden="true" className="size-4 shrink-0" />
              )}
              <span className={`min-w-0 flex-1 truncate ${option.category ? "" : "text-muted"}`}>
                {option.name}
              </span>
              {selected ? <Check aria-hidden="true" className="size-4 shrink-0 text-ink" /> : null}
            </button>
          );
        })}
      </div>
    </>
  );
}

/** Which category a todo goes in, made in Settings, or none. With none made yet, says so. */
function CategoryRow({
  categories,
  value,
  onChange,
}: {
  categories: readonly Category[];
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <Row icon={Hash} label="Category" htmlFor={id}>
      {categories.length === 0 ? (
        <span id={id} className="text-sm text-muted">
          Add one in Settings
        </span>
      ) : (
        <CategoryPicker id={id} categories={categories} value={value} onChange={onChange} />
      )}
    </Row>
  );
}

/**
 * A todo's category chip, written before its name like a word: the name's first line starts after
 * the chip, and the lines after it start at the left, under it. A text box can't wrap around
 * anything, so the chip sits over the name's box, which indents its first line by the chip's width.
 * Put `chip` and the name's text box in a `relative` box, and give the text box `indent` as style.
 */
function useCategoryBeforeName(category: Category | undefined) {
  const chipRef = useRef<HTMLSpanElement>(null);
  const [chipWidth, setChipWidth] = useState(0);
  const categoryId = category?.id;

  useLayoutEffect(() => {
    const chip = chipRef.current;
    if (!chip) return;
    // Measured before the page is drawn, so the name never shows under the chip.
    const measure = () => setChipWidth(chip.offsetWidth);
    measure();
    // And again whenever it changes size, like a longer category name.
    const observer = new ResizeObserver(measure);
    observer.observe(chip);
    return () => observer.disconnect();
  }, [categoryId]);

  const chip = category ? (
    // Hidden from screen readers: the Category row says it.
    <span ref={chipRef} aria-hidden="true" className="absolute top-1 left-0 flex max-w-[45%]">
      <CategoryChip name={category.name} color={category.color} />
    </span>
  ) : null;
  // The chip and the 8px between it and the name.
  const indent = category && chipWidth ? { textIndent: chipWidth + 8 } : undefined;

  return { chip, indent };
}

function PriorityField({ value, onChange }: { value: Priority; onChange: (value: Priority) => void }) {
  const name = useId();
  return (
    <div
      role="radiogroup"
      aria-label="Priority"
      className="flex min-h-[52px] items-center justify-between gap-2"
    >
      <span aria-hidden="true" className="flex items-center gap-2.5 text-base text-text">
        <Flag className="size-5 text-ink" />
        Priority
      </span>
      <div className="flex gap-1">
        {PRIORITIES.map((priority) => {
          const checked = priority.value === value;
          return (
            <label
              key={priority.value}
              className={`cursor-pointer rounded-lg px-3 py-1.5 text-sm transition-colors max-[340px]:px-1.5 has-focus-visible:outline-2 has-focus-visible:outline-offset-1 has-focus-visible:outline-ink ${
                checked ? priority.pill : "font-medium text-muted hover:bg-field"
              }`}
            >
              <input
                type="radio"
                name={name}
                value={priority.value}
                checked={checked}
                onChange={() => onChange(priority.value)}
                className="sr-only"
              />
              {priority.label}
            </label>
          );
        })}
      </div>
    </div>
  );
}

function ProblemLine({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="mt-2 text-sm leading-5 text-danger">
      {message}
    </p>
  );
}

export function AddTodoSheet({
  today,
  startDate,
  startTime,
  categories,
  onAdd,
  onClose,
}: {
  today: DateKey;
  startDate: DateKey;
  /** A time to start with, like one clicked on the timeline. */
  startTime?: TimeKey;
  /** The account's categories, one of which the todo can go in. */
  categories: readonly Category[];
  onAdd: (todo: NewTodo, categoryId: string | null) => void;
  onClose: () => void;
}) {
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState(startDate < today ? today : startDate);
  const [dueTime, setDueTime] = useState(startTime ?? "");
  const [priority, setPriority] = useState<Priority>("medium");
  const [duration, setDuration] = useState("");
  const [reminder, setReminder] = useState("");
  const [categoryId, setCategoryId] = useState("");
  // Found each time, so a category deleted in another tab meanwhile isn't kept.
  const category = categories.find(({ id }) => id === categoryId);
  const { chip: categoryChip, indent: nameIndent } = useCategoryBeforeName(category);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => titleRef.current?.focus(), []);

  const canAdd = cleanTitle(title).length > 0;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!canAdd) return;
    const wrong = scheduleProblem(dueDate, reminder, today, { date: true, reminder: true });
    if (wrong) {
      setProblem(wrong);
      return;
    }
    onAdd(
      {
        title: cleanTitle(title),
        description: description.trim() || undefined,
        dueDate,
        dueTime: dueTime || undefined,
        reminderTime: reminder || undefined,
        duration: duration ? Number(duration) : undefined,
        priority,
      },
      category?.id ?? null,
    );
  };

  const titleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      descriptionRef.current?.focus();
    }
  };

  return (
    <Sheet label="Add todo" medium onRequestClose={onClose}>
      <form onSubmit={submit} noValidate>
        <div className="relative pr-8">
          {categoryChip}
          <textarea
            ref={titleRef}
            rows={1}
            value={title}
            maxLength={120}
            aria-label="Todo name"
            placeholder="Todo name"
            onChange={(event) => setTitle(event.target.value)}
            onKeyDown={titleKeyDown}
            style={nameIndent}
            className={`${TEXT_FIELD} py-1 text-[22px] leading-7 font-bold placeholder:text-muted`}
          />
        </div>
        <textarea
          ref={descriptionRef}
          rows={1}
          value={description}
          maxLength={500}
          aria-label="Description, optional"
          placeholder="Description"
          onChange={(event) => setDescription(event.target.value)}
          className={`${TEXT_FIELD} mt-1 max-h-40 py-1 text-base leading-[22px] placeholder:text-muted`}
        />

        <div className="mt-1">
          <DateRow
            value={dueDate}
            time={dueTime}
            today={today}
            onChange={(date, time) => {
              setDueDate(date);
              setDueTime(time);
              setProblem(null);
            }}
          />
          <PriorityField value={priority} onChange={setPriority} />
          <CategoryRow categories={categories} value={categoryId} onChange={setCategoryId} />
          <DurationRow value={duration} onChange={setDuration} />
          <TimeRow
            icon={Bell}
            label="Reminder"
            value={reminder}
            reminderDate={dueDate}
            onChange={(value) => {
              setReminder(value);
              setProblem(null);
            }}
          />
        </div>

        <ProblemLine message={problem} />
        <button
          type="submit"
          disabled={!canAdd}
          className={`${MAIN_BUTTON} bg-primary text-white enabled:hover:bg-primary-pressed`}
        >
          Add todo
        </button>
      </form>
    </Sheet>
  );
}

/**
 * A todo's details. Like the Android sheet there's no edit mode: change anything, and it's saved
 * when the sheet closes.
 */
export function TodoDetailsSheet({
  todo,
  today,
  onSave,
  onToggle,
  onDelete,
  onClose,
}: {
  todo: Todo;
  today: DateKey;
  onSave: (changes: TodoChanges) => void;
  onToggle: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  // Compared against the todo as it was on opening, so a phone change that arrives meanwhile
  // isn't undone by fields nobody touched here.
  const [opened] = useState(todo);
  const [title, setTitle] = useState(todo.title);
  const [description, setDescription] = useState(todo.description ?? "");
  const [dueDate, setDueDate] = useState(todo.dueDate);
  const [dueTime, setDueTime] = useState(todo.dueTime ?? "");
  const [priority, setPriority] = useState(todo.priority);
  const [duration, setDuration] = useState(todo.duration ? String(todo.duration) : "");
  const [reminder, setReminder] = useState(todo.reminderTime ?? "");
  const { categories, categoryOf, setTodoCategory } = useApp();
  const [openedCategoryId] = useState(() => categoryOf(todo.id)?.id ?? "");
  const [categoryId, setCategoryId] = useState(openedCategoryId);
  // Found each time, so a category deleted in another tab meanwhile isn't kept.
  const category = categories.find(({ id }) => id === categoryId);
  const { chip: categoryChip, indent: nameIndent } = useCategoryBeforeName(category);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const tomorrow = toDateKey(addDays(fromDateKey(today), 1));
  // Only for a todo still to do that's due today or overdue: one due later would move earlier.
  const canMoveToTomorrow = !todo.completed && dueDate <= today;

  /** Saves what changed, on `date` if given. False when something needs fixing first. */
  const saveChanges = (date: DateKey = dueDate) => {
    const dateChanged = date !== opened.dueDate;
    const reminderChanged = reminder !== (opened.reminderTime ?? "");
    const wrong = scheduleProblem(date, reminder, today, {
      date: dateChanged,
      reminder: reminderChanged,
    });
    if (wrong) {
      setProblem(wrong);
      return false;
    }

    const changes: TodoChanges = {};
    const nextTitle = cleanTitle(title);
    // A name can't be emptied: clearing it puts the old one back.
    if (nextTitle && nextTitle !== opened.title) changes.title = nextTitle;
    const nextDescription = description.trim();
    if (nextDescription !== (opened.description?.trim() ?? "")) {
      changes.description = nextDescription || undefined;
    }
    if (dateChanged) changes.dueDate = date;
    if (dueTime !== (opened.dueTime ?? "")) changes.dueTime = dueTime || undefined;
    if (priority !== opened.priority) changes.priority = priority;
    const nextDuration = duration ? Number(duration) : undefined;
    if (nextDuration !== (opened.duration || undefined)) changes.duration = nextDuration;
    if (reminderChanged) changes.reminderTime = reminder || undefined;

    if (Object.keys(changes).length > 0) onSave(changes);
    // Kept in this browser, apart from the todo itself.
    if (categoryId !== openedCategoryId) setTodoCategory(todo.id, category?.id ?? null);
    return true;
  };

  const close = () => {
    if (saveChanges()) onClose();
  };

  const toggle = () => {
    if (!saveChanges()) return;
    onToggle();
    onClose();
  };

  /** Same due time and reminder, a day on from today. Anything else changed here is saved too. */
  const moveToTomorrow = () => {
    if (saveChanges(tomorrow)) onClose();
  };

  return (
    <Sheet
      label="Todo details"
      medium
      // While asking about deleting, closing means "no" first.
      onRequestClose={confirmingDelete ? () => setConfirmingDelete(false) : close}
    >
      <div className="absolute top-3 right-[52px] z-10">
        <OverflowMenu
          label="Todo options"
          actions={[
            ...(canMoveToTomorrow ? [{ label: "Move to tomorrow", onSelect: moveToTomorrow }] : []),
            { label: "Delete", destructive: true, onSelect: () => setConfirmingDelete(true) },
          ]}
        />
      </div>
      <div className="relative pr-[72px]">
        {categoryChip}
        <textarea
          rows={1}
          value={title}
          maxLength={120}
          aria-label="Todo name"
          placeholder="Todo name"
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              event.currentTarget.blur();
            }
          }}
          style={nameIndent}
          className={`${TEXT_FIELD} py-1 text-[22px] leading-7 font-bold placeholder:text-muted ${
            todo.completed ? "text-subtle line-through" : "text-text"
          }`}
        />
      </div>
      <textarea
        rows={1}
        value={description}
        maxLength={500}
        aria-label="Description"
        placeholder="Add description"
        onChange={(event) => setDescription(event.target.value)}
        className={`${TEXT_FIELD} mt-1 max-h-40 py-1 text-base leading-[22px] text-muted placeholder:text-subtle`}
      />

      <div className="my-3 h-px bg-line" />

      <DateRow
        value={dueDate}
        time={dueTime}
        today={today}
        onChange={(date, time) => {
          setDueDate(date);
          setDueTime(time);
          setProblem(null);
        }}
      />
      <PriorityField value={priority} onChange={setPriority} />
      <CategoryRow categories={categories} value={categoryId} onChange={setCategoryId} />
      <DurationRow value={duration} onChange={setDuration} />
      <TimeRow
        icon={Bell}
        label="Reminder"
        value={reminder}
        reminderDate={dueDate}
        onChange={(value) => {
          setReminder(value);
          setProblem(null);
        }}
      />

      <ProblemLine message={problem} />
      {confirmingDelete ? (
        <div role="group" aria-label="Delete this todo?" className="mt-3">
          <p className="text-base font-semibold text-text">Delete this todo?</p>
          <p className="mt-1 text-sm leading-5 wrap-break-word text-muted">
            “{todo.title}” will be deleted. This can’t be undone.
          </p>
          <div className="flex gap-3">
            <button
              type="button"
              autoFocus
              onClick={() => setConfirmingDelete(false)}
              className={`${MAIN_BUTTON} bg-field text-text hover:bg-line`}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onDelete();
                onClose();
              }}
              className={`${MAIN_BUTTON} bg-danger text-on-status hover:brightness-95`}
            >
              Delete
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={toggle}
          className={`${MAIN_BUTTON} ${
            todo.completed
              ? "bg-field text-text hover:bg-line"
              : "bg-primary text-white hover:bg-primary-pressed"
          }`}
        >
          {todo.completed ? (
            <Undo2 aria-hidden="true" className="size-5" />
          ) : (
            <Check aria-hidden="true" className="size-5" />
          )}
          {todo.completed ? "Mark as not done" : "Mark as done"}
        </button>
      )}
    </Sheet>
  );
}
