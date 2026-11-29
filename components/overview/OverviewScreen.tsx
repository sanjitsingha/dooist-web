"use client";

import { CalendarClock, CircleAlert, ListTodo, type LucideIcon } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";

import { useApp } from "@/components/app/AppShell";
import { PageHeader } from "@/components/app/PageHeader";
import { TodoCard } from "@/components/home/TodoCard";
import { TodoDetailsSheet } from "@/components/home/TodoSheets";
import { addDays, formatActivityDay, fromDateKey, toDateKey, type DateKey } from "@/lib/dates";
import { compareTodos, type Todo } from "@/lib/todos";

/** Overview: a summary of where your todos stand, in a few sentences. */
export function OverviewScreen() {
  const { today, todos, status, updateTodo, toggleTodo, deleteTodo } = useApp();
  const [openId, setOpenId] = useState<string | null>(null);

  const groups = useMemo(() => {
    if (!today) return { today: 0, overdue: [], weekend: [] };
    const now = fromDateKey(today);
    // The coming Sunday, or next Sunday when today is one.
    const sunday = toDateKey(addDays(now, (7 - now.getDay()) % 7 || 7));
    // A done todo is off your plate, so only open ones count.
    const open = todos.filter((todo) => !todo.completed).sort(compareByDateAndPriority);
    return {
      today: open.filter((todo) => todo.dueDate === today).length,
      overdue: open.filter((todo) => todo.dueDate < today),
      weekend: open.filter((todo) => todo.dueDate > today && todo.dueDate <= sunday),
    };
  }, [todos, today]);
  const detailsTodo = openId ? todos.find((todo) => todo.id === openId) : undefined;

  return (
    <div className="mx-auto w-full max-w-[720px] px-4 md:px-8">
      <div className="sticky top-0 z-10 bg-page">
        <PageHeader title="Overview" />
        {status === "ready" && today ? (
          <>
            <Summary
              today={groups.today}
              overdue={groups.overdue.length}
              weekend={groups.weekend.length}
            />
            <hr className="mt-6 border-t border-line" />
          </>
        ) : null}
      </div>
      {status === "ready" && today ? (
        <TodoCategories
          overdue={groups.overdue}
          weekend={groups.weekend}
          today={fromDateKey(today)}
          onOpen={(todo) => setOpenId(todo.id)}
          onToggle={toggleTodo}
        />
      ) : status === "error" ? null : (
        <div role="status" className="flex flex-col gap-3 pt-2">
          <span className="sr-only">Loading your todos…</span>
          <span aria-hidden="true" className="h-8 w-3/4 animate-pulse rounded-lg bg-field" />
          <span aria-hidden="true" className="h-8 w-1/2 animate-pulse rounded-lg bg-field" />
        </div>
      )}
      {detailsTodo && today ? (
        <TodoDetailsSheet
          key={detailsTodo.id}
          todo={detailsTodo}
          today={today}
          onClose={() => setOpenId(null)}
          onSave={(changes) => updateTodo(detailsTodo.id, changes)}
          onToggle={() => toggleTodo(detailsTodo)}
          onDelete={() => deleteTodo(detailsTodo.id)}
        />
      ) : null}
    </div>
  );
}

function compareByDateAndPriority(a: Todo, b: Todo): number {
  return a.dueDate.localeCompare(b.dueDate) || compareTodos(a, b);
}

function groupByDueDate(todos: readonly Todo[]) {
  const days = new Map<DateKey, Todo[]>();
  for (const todo of todos) {
    const list = days.get(todo.dueDate);
    if (list) list.push(todo);
    else days.set(todo.dueDate, [todo]);
  }
  return [...days].map(([day, items]) => ({ day, items }));
}

function TodoCategories({
  overdue,
  weekend,
  today,
  onOpen,
  onToggle,
}: {
  overdue: readonly Todo[];
  weekend: readonly Todo[];
  today: Date;
  onOpen: (todo: Todo) => void;
  onToggle: (todo: Todo) => void;
}) {
  return (
    <div className="pt-6">
      <TodoCategory
        title="Left over from earlier days"
        emptyMessage="No todos left over from earlier days."
        todos={overdue}
        today={today}
        onOpen={onOpen}
        onToggle={onToggle}
      />
      <TodoCategory
        title="Coming by the weekend"
        emptyMessage="No more todos coming up by the weekend."
        todos={weekend}
        today={today}
        onOpen={onOpen}
        onToggle={onToggle}
      />
    </div>
  );
}

function TodoCategory({
  title,
  emptyMessage,
  todos,
  today,
  onOpen,
  onToggle,
}: {
  title: string;
  emptyMessage: string;
  todos: readonly Todo[];
  today: Date;
  onOpen: (todo: Todo) => void;
  onToggle: (todo: Todo) => void;
}) {
  return (
    <section className="mb-6">
      <h2 className="mb-3 flex items-baseline gap-2 text-base font-bold text-text">
        {title}
        <span className="font-normal text-muted">{todos.length}</span>
      </h2>
      {todos.length === 0 ? (
        <p className="pb-2 text-sm text-muted">{emptyMessage}</p>
      ) : (
        groupByDueDate(todos).map(({ day, items }) => (
          <section key={day} className="mb-5">
            <h3 className="flex items-baseline gap-2 border-b border-line px-0.5 pb-2 text-sm font-bold text-text">
              {formatActivityDay(day, today)}
              <span className="font-normal text-muted">{items.length}</span>
            </h3>
            <div className="pt-2">
              {items.map((todo) => (
                <TodoCard
                  key={todo.id}
                  todo={todo}
                  now={today}
                  onOpen={onOpen}
                  onToggle={onToggle}
                />
              ))}
            </div>
          </section>
        ))
      )}
    </section>
  );
}

const SENTENCE =
  "text-[28px] leading-[1.35] font-semibold tracking-[-0.6px] text-subtle md:text-[32px]";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/**
 * One sentence: "You have 3 todos today, 2 left over from earlier days and 4 more coming up by the
 * weekend". Only open todos count. The counts are bright, the words gray.
 */
function Summary({ today, overdue, weekend }: { today: number; overdue: number; weekend: number }) {
  const anyBefore = today + overdue > 0;

  return (
    <p className={`pt-2 ${SENTENCE}`}>
      You have{" "}
      <Count icon={ListTodo} color="text-primary">
        {today === 0 ? "no todos" : plural(today, "todo")}
      </Count>{" "}
      today
      {overdue > 0 ? (
        <>
          ,{" "}
          <Count icon={CircleAlert} color="text-danger">
            {overdue}
          </Count>{" "}
          left over from earlier days
        </>
      ) : null}{" "}
      and{" "}
      <Count icon={CalendarClock} color="text-amber-dark">
        {weekend === 0 ? (anyBefore ? "nothing else" : "nothing") : weekend}
      </Count>{" "}
      {weekend > 0 && anyBefore ? "more " : ""}coming up by the weekend.
    </p>
  );
}

function Count({
  icon: Icon,
  color,
  children,
}: {
  icon: LucideIcon;
  color: string;
  children: ReactNode;
}) {
  return (
    <span className="whitespace-nowrap text-text">
      <Icon
        aria-hidden="true"
        strokeWidth={2.25}
        className={`mr-1.5 inline-block size-[0.9em] -translate-y-[0.08em] align-middle ${color}`}
      />
      {children}
    </span>
  );
}
