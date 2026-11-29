import { randomBytes } from "node:crypto";

import type { Priority, TodoRow } from "@/lib/database.types";
import { createAdminClient } from "@/lib/supabase/admin";

import { MCP_SCOPES } from "./config";

type JsonObject = Record<string, unknown>;

export type McpTool = {
  name: string;
  description: string;
  inputSchema: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
    additionalProperties: false;
  };
  annotations: {
    readOnlyHint: boolean;
    destructiveHint: boolean;
    idempotentHint: boolean;
    openWorldHint: false;
  };
};

export type McpIdentity = { userId: string; scopes: string[] };

const annotations = (
  readOnlyHint: boolean,
  destructiveHint = false,
  idempotentHint = true,
): McpTool["annotations"] => ({
  readOnlyHint,
  destructiveHint,
  idempotentHint,
  openWorldHint: false,
});

const objectSchema = (
  properties: Record<string, unknown>,
  required?: string[],
): McpTool["inputSchema"] => ({
  type: "object",
  properties,
  ...(required ? { required } : {}),
  additionalProperties: false,
});

const dueDateField = {
  type: "string",
  description: "Due date in YYYY-MM-DD format.",
  pattern: "^\\d{4}-\\d{2}-\\d{2}$",
};
const timeField = {
  type: ["string", "null"],
  description: "Time in 24-hour HH:mm format, or null to clear.",
  pattern: "^([01]\\d|2[0-3]):[0-5]\\d$",
};

export const MCP_TOOLS: McpTool[] = [
  {
    name: "list_todos",
    description:
      "List active Dooist todos. Use search_todos for matching text and list_deleted_todos for soft-deleted items.",
    inputSchema: objectSchema(
      {
        offset: { type: "integer", minimum: 0 },
        status: {
          type: "string",
          enum: ["open", "completed", "all"],
          description: "Which active todos to include. Defaults to all.",
        },
        due_after: { ...dueDateField, description: "Only todos due on or after this date." },
        due_before: { ...dueDateField, description: "Only todos due on or before this date." },
        limit: { type: "integer", minimum: 1, maximum: 100 },
      },
    ),
    annotations: annotations(true),
  },
  {
    name: "search_todos",
    description: "Search the titles and descriptions of active Dooist todos.",
    inputSchema: objectSchema(
      {
        query: { type: "string", minLength: 1, maxLength: 100 },
        offset: { type: "integer", minimum: 0 },
        limit: { type: "integer", minimum: 1, maximum: 100 },
      },
      ["query"],
    ),
    annotations: annotations(true),
  },
  {
    name: "list_deleted_todos",
    description: "List todos soft-deleted within the last 30 days so they can be restored.",
    inputSchema: objectSchema({
      offset: { type: "integer", minimum: 0 },
      limit: { type: "integer", minimum: 1, maximum: 100 },
    }),
    annotations: annotations(true),
  },
  {
    name: "create_todo",
    description: "Create a todo in the connected Dooist account.",
    inputSchema: objectSchema(
      {
        title: { type: "string", minLength: 1, maxLength: 300 },
        description: { type: ["string", "null"], maxLength: 5000 },
        due_date: dueDateField,
        due_time: timeField,
        reminder_time: timeField,
        duration: { type: ["integer", "null"], minimum: 1, maximum: 1440 },
        priority: { type: "string", enum: ["high", "medium", "low"] },
      },
      ["title", "due_date"],
    ),
    annotations: annotations(false, false, false),
  },
  {
    name: "update_todo",
    description: "Edit an active todo. Set description or time fields to null to clear them.",
    inputSchema: objectSchema(
      {
        todo_id: { type: "string", minLength: 1 },
        title: { type: "string", minLength: 1, maxLength: 300 },
        description: { type: ["string", "null"], maxLength: 5000 },
        due_date: dueDateField,
        due_time: timeField,
        reminder_time: timeField,
        duration: { type: ["integer", "null"], minimum: 1, maximum: 1440 },
        priority: { type: "string", enum: ["high", "medium", "low"] },
      },
      ["todo_id"],
    ),
    annotations: annotations(false, false, false),
  },
  {
    name: "set_todo_completed",
    description: "Mark an active todo completed or reopen it.",
    inputSchema: objectSchema(
      {
        todo_id: { type: "string", minLength: 1 },
        completed: { type: "boolean" },
      },
      ["todo_id", "completed"],
    ),
    annotations: annotations(false, false, false),
  },
  {
    name: "soft_delete_todo",
    description:
      "Soft-delete a todo so it remains restorable for 30 days. Before calling, show the user which todo will be deleted and ask for explicit confirmation; only call with confirm=true after they confirm.",
    inputSchema: objectSchema(
      {
        todo_id: { type: "string", minLength: 1 },
        confirm: {
          type: "boolean",
          description: "Must be true only after the user explicitly confirms this deletion.",
        },
      },
      ["todo_id", "confirm"],
    ),
    annotations: annotations(false, true, false),
  },
  {
    name: "restore_todo",
    description: "Restore a todo soft-deleted within the last 30 days.",
    inputSchema: objectSchema({ todo_id: { type: "string", minLength: 1 } }, ["todo_id"]),
    annotations: annotations(false, false, false),
  },
];

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requiredString(args: JsonObject, key: string, maxLength = 5000) {
  const value = args[key];
  if (typeof value !== "string" || !value.trim() || value.length > maxLength) {
    throw new Error(`${key} must be a non-empty string of at most ${maxLength} characters.`);
  }
  return value.trim();
}

function optionalText(args: JsonObject, key: string, maxLength: number): string | null | undefined {
  if (!(key in args)) return undefined;
  const value = args[key];
  if (value === null) return null;
  if (typeof value !== "string" || value.length > maxLength) {
    throw new Error(`${key} must be a string of at most ${maxLength} characters, or null.`);
  }
  return value;
}

function validDate(value: unknown, key: string) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(Date.parse(`${value}T00:00:00.000Z`)) ||
    new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) !== value
  ) {
    throw new Error(`${key} must be a valid YYYY-MM-DD date.`);
  }
  return value;
}

function optionalTime(args: JsonObject, key: string): string | null | undefined {
  if (!(key in args)) return undefined;
  const value = args[key];
  if (value === null) return null;
  if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw new Error(`${key} must be a valid HH:mm time, or null.`);
  }
  return value;
}

function optionalDuration(args: JsonObject, key: string): number | null | undefined {
  if (!(key in args)) return undefined;
  const value = args[key];
  if (value === null) return null;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 1440) {
    throw new Error(`${key} must be a whole number from 1 to 1440, or null.`);
  }
  return value;
}

function priority(value: unknown): Priority {
  if (value === "high" || value === "medium" || value === "low") return value;
  throw new Error("priority must be high, medium, or low.");
}

function pageSize(args: JsonObject) {
  const value = args.limit ?? 50;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 100) {
    throw new Error("limit must be a whole number from 1 to 100.");
  }
  return value;
}

function pageOffset(args: JsonObject) {
  const value = args.offset ?? 0;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 100_000) {
    throw new Error("offset must be a whole number from 0 to 100000.");
  }
  return value;
}

function pageResult(rows: TodoRow[], offset: number, limit: number) {
  const items = rows.slice(0, limit).map(formatTodo);
  const hasMore = rows.length > limit;
  return {
    items,
    offset,
    limit,
    has_more: hasMore,
    next_offset: hasMore ? offset + limit : null,
  };
}

function formatTodo(row: TodoRow) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    due_date: row.due_date,
    due_time: row.due_time,
    reminder_time: row.reminder_time,
    duration: row.duration,
    priority: row.priority,
    completed: row.completed,
    completed_at: row.completed_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at,
  };
}

function requireScope(identity: McpIdentity, scope: (typeof MCP_SCOPES)[number]) {
  if (!identity.scopes.includes(scope)) throw new Error(`This connection does not have ${scope} permission.`);
}

export async function callMcpTool(name: string, input: unknown, identity: McpIdentity) {
  if (!isObject(input)) throw new Error("Tool arguments must be an object.");
  const args = input;
  const admin = createAdminClient();
  const userId = identity.userId;
  const deletedBefore = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  if (name === "list_todos" || name === "search_todos") {
    requireScope(identity, "todos:read");
    const limit = pageSize(args);
    const offset = pageOffset(args);
    let query = admin
      .from("todos")
      .select("*")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .order("due_date", { ascending: true })
      .order("due_time", { ascending: true })
      .range(offset, offset + limit);
    if (name === "list_todos") {
      if (args.status !== undefined && !["open", "completed", "all"].includes(String(args.status))) {
        throw new Error("status must be open, completed, or all.");
      }
      if (args.status === "open") query = query.eq("completed", false);
      if (args.status === "completed") query = query.eq("completed", true);
      if (args.due_after !== undefined) query = query.gte("due_date", validDate(args.due_after, "due_after"));
      if (args.due_before !== undefined) query = query.lte("due_date", validDate(args.due_before, "due_before"));
    } else {
      const term = requiredString(args, "query", 100)
        .replaceAll("\\", "\\\\")
        .replaceAll('"', '\\"')
        .replaceAll("%", "\\%")
        .replaceAll("_", "\\_");
      query = query.or(`title.ilike."%${term}%",description.ilike."%${term}%"`);
    }
    const { data, error } = await query;
    if (error) throw new Error("Could not read todos from Dooist.");
    return pageResult(data, offset, limit);
  }

  if (name === "list_deleted_todos") {
    requireScope(identity, "todos:read");
    const limit = pageSize(args);
    const offset = pageOffset(args);
    const { data, error } = await admin
      .from("todos")
      .select("*")
      .eq("user_id", userId)
      .not("deleted_at", "is", null)
      .gte("deleted_at", deletedBefore)
      .order("deleted_at", { ascending: false })
      .range(offset, offset + limit);
    if (error) throw new Error("Could not read recently deleted todos from Dooist.");
    return pageResult(data, offset, limit);
  }

  if (name === "create_todo") {
    requireScope(identity, "todos:write");
    const title = requiredString(args, "title", 300);
    const description = optionalText(args, "description", 5000);
    const dueDate = validDate(args.due_date, "due_date");
    const dueTime = optionalTime(args, "due_time");
    const reminderTime = optionalTime(args, "reminder_time");
    const duration = optionalDuration(args, "duration");
    const level = args.priority === undefined ? "medium" : priority(args.priority);
    const now = new Date().toISOString();
    const id = `${Date.now().toString(36)}-${randomBytes(6).toString("base64url")}`;
    const { data, error } = await admin
      .from("todos")
      .insert({
        id,
        user_id: userId,
        title,
        description: description ?? null,
        due_date: dueDate,
        due_time: dueTime ?? null,
        reminder_time: reminderTime ?? null,
        duration: duration ?? null,
        priority: level,
        completed: false,
        completed_at: null,
        created_at: now,
        updated_at: now,
        deleted_at: null,
      })
      .select("*")
      .single();
    if (error) throw new Error("Could not create the todo in Dooist.");
    return formatTodo(data);
  }

  if (name === "update_todo") {
    requireScope(identity, "todos:write");
    const id = requiredString(args, "todo_id", 100);
    const patch: {
      title?: string;
      description?: string | null;
      due_date?: string;
      due_time?: string | null;
      reminder_time?: string | null;
      duration?: number | null;
      priority?: Priority;
    } = {};
    if ("title" in args) patch.title = requiredString(args, "title", 300);
    if ("description" in args) patch.description = optionalText(args, "description", 5000) ?? null;
    if ("due_date" in args) patch.due_date = validDate(args.due_date, "due_date");
    if ("due_time" in args) patch.due_time = optionalTime(args, "due_time") ?? null;
    if ("reminder_time" in args) patch.reminder_time = optionalTime(args, "reminder_time") ?? null;
    if ("duration" in args) patch.duration = optionalDuration(args, "duration") ?? null;
    if ("priority" in args) patch.priority = priority(args.priority);
    if (Object.keys(patch).length === 0) throw new Error("Provide at least one field to update.");

    const { data, error } = await admin
      .from("todos")
      .update(patch)
      .eq("user_id", userId)
      .eq("id", id)
      .is("deleted_at", null)
      .select("*")
      .maybeSingle();
    if (error) throw new Error("Could not update the todo in Dooist.");
    if (!data) throw new Error("No active todo with that id was found.");
    return formatTodo(data);
  }

  if (name === "set_todo_completed") {
    requireScope(identity, "todos:write");
    const id = requiredString(args, "todo_id", 100);
    if (typeof args.completed !== "boolean") throw new Error("completed must be true or false.");
    const { data, error } = await admin
      .from("todos")
      .update({
        completed: args.completed,
        completed_at: args.completed ? new Date().toISOString() : null,
      })
      .eq("user_id", userId)
      .eq("id", id)
      .is("deleted_at", null)
      .select("*")
      .maybeSingle();
    if (error) throw new Error("Could not change the todo completion status.");
    if (!data) throw new Error("No active todo with that id was found.");
    return formatTodo(data);
  }

  if (name === "soft_delete_todo") {
    requireScope(identity, "todos:write");
    const id = requiredString(args, "todo_id", 100);
    if (args.confirm !== true) throw new Error("User confirmation is required before deletion.");
    const { data, error } = await admin
      .from("todos")
      .update({ deleted_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("id", id)
      .is("deleted_at", null)
      .select("*")
      .maybeSingle();
    if (error) throw new Error("Could not soft-delete the todo.");
    if (!data) throw new Error("No active todo with that id was found.");
    return { deleted: true, todo: formatTodo(data) };
  }

  if (name === "restore_todo") {
    requireScope(identity, "todos:write");
    const id = requiredString(args, "todo_id", 100);
    const { data, error } = await admin
      .from("todos")
      .update({ deleted_at: null })
      .eq("user_id", userId)
      .eq("id", id)
      .not("deleted_at", "is", null)
      .gte("deleted_at", deletedBefore)
      .select("*")
      .maybeSingle();
    if (error) throw new Error("Could not restore the todo.");
    if (!data) throw new Error("No restorable todo with that id was found.");
    return formatTodo(data);
  }

  throw new Error(`Unknown tool: ${name}`);
}
