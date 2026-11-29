import { createAdminClient } from "@/lib/supabase/admin";
import { getMcpBaseUrl, MCP_PROTOCOL_VERSION } from "@/lib/mcp/config";
import { canonicalResource, hashToken, parseScopes } from "@/lib/mcp/oauth";
import { callMcpTool, MCP_TOOLS, type McpIdentity } from "@/lib/mcp/tools";

export const runtime = "nodejs";

type JsonRpcRequest = {
  jsonrpc?: unknown;
  id?: unknown;
  method?: unknown;
  params?: unknown;
};

const ALLOWED_ORIGINS = new Set(["https://chatgpt.com", "https://chat.openai.com"]);

function originError(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return null;
  try {
    const url = new URL(origin);
    if (url.origin === origin && ALLOWED_ORIGINS.has(url.origin)) return null;
  } catch {
    return new Response("Forbidden origin.", { status: 403 });
  }
  return new Response("Forbidden origin.", { status: 403 });
}

function isJsonRpcId(value: unknown): value is string | number | null {
  return value === null || typeof value === "string" || (typeof value === "number" && Number.isFinite(value));
}

function unauthorized() {
  const baseUrl = getMcpBaseUrl();
  return new Response(null, {
    status: 401,
    headers: {
      "WWW-Authenticate": `Bearer resource_metadata="${baseUrl.replace(/\/$/, "")}/.well-known/oauth-protected-resource", scope="todos:read todos:write"`,
      "Cache-Control": "no-store",
    },
  });
}

async function authenticate(request: Request): Promise<McpIdentity | null> {
  const header = request.headers.get("authorization");
  const match = header?.match(/^Bearer ([A-Za-z0-9_-]+)$/);
  if (!match) return null;

  const { data, error } = await createAdminClient()
    .from("mcp_oauth_access_tokens")
    .select("user_id, scope, resource")
    .eq("token_hash", hashToken(match[1]))
    .eq("resource", canonicalResource())
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (error) {
    console.error("Could not validate ChatGPT MCP access token:", error);
    throw new Error("MCP authentication service unavailable.");
  }
  const scopes = data ? parseScopes(data.scope) : null;
  if (!data || !scopes) return null;
  return { userId: data.user_id, scopes };
}

function jsonRpc(id: string | number | null, result: unknown) {
  return Response.json(
    { jsonrpc: "2.0", id, result },
    { headers: { "Cache-Control": "no-store" } },
  );
}

function jsonRpcError(id: string | number | null, code: number, message: string) {
  return Response.json(
    { jsonrpc: "2.0", id, error: { code, message } },
    { headers: { "Cache-Control": "no-store" } },
  );
}

function toolResult(value: unknown) {
  const structuredContent =
    value && typeof value === "object" && !Array.isArray(value)
      ? value
      : { items: value };
  return {
    content: [{ type: "text", text: JSON.stringify(value) }],
    structuredContent,
  };
}

export async function POST(request: Request) {
  const invalidOrigin = originError(request);
  if (invalidOrigin) return invalidOrigin;
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return new Response("Content-Type must be application/json.", { status: 415 });
  }
  let identity: McpIdentity | null;
  try {
    identity = await authenticate(request);
  } catch (error) {
    console.error("ChatGPT MCP authentication failed:", error);
    return new Response("MCP authentication service unavailable.", { status: 503 });
  }
  if (!identity) return unauthorized();

  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > 100_000) {
    return new Response("Request body is too large.", { status: 413 });
  }

  let message: JsonRpcRequest;
  try {
    const parsed: unknown = JSON.parse(rawBody);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return new Response("A single JSON-RPC request object is required.", { status: 400 });
    }
    message = parsed as JsonRpcRequest;
  } catch {
    return new Response("Invalid JSON.", { status: 400 });
  }

  if (message.jsonrpc !== "2.0" || typeof message.method !== "string") {
    return jsonRpcError(isJsonRpcId(message.id) ? message.id : null, -32600, "Invalid Request");
  }
  const hasId = Object.prototype.hasOwnProperty.call(message, "id");
  if (hasId && !isJsonRpcId(message.id)) {
    return jsonRpcError(null, -32600, "Invalid Request");
  }
  if (!hasId) {
    return new Response(null, { status: 202, headers: { "Cache-Control": "no-store" } });
  }
  const id = message.id as string | number | null;
  const params =
    typeof message.params === "object" && message.params !== null && !Array.isArray(message.params)
      ? (message.params as Record<string, unknown>)
      : {};

  if (message.method === "initialize") {
    const requestedVersion = params.protocolVersion;
    if (typeof requestedVersion !== "string") {
      return jsonRpcError(id, -32602, "Missing protocolVersion.");
    }
    const protocolVersion = [
      "2024-11-05",
      "2025-03-26",
      "2025-06-18",
      MCP_PROTOCOL_VERSION,
    ].includes(requestedVersion)
      ? requestedVersion
      : MCP_PROTOCOL_VERSION;
    return jsonRpc(id, {
      protocolVersion,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "dooist", version: "1.0.0" },
      instructions:
        "Use this server only for the signed-in user's Dooist todos. Always ask the user before calling soft_delete_todo.",
    });
  }

  if (message.method === "ping") return jsonRpc(id, {});
  if (message.method === "tools/list") return jsonRpc(id, { tools: MCP_TOOLS });
  if (message.method !== "tools/call") {
    return jsonRpcError(id, -32601, `Method not found: ${message.method}`);
  }

  const name = params.name;
  if (typeof name !== "string") return jsonRpcError(id, -32602, "Tool name is required.");
  try {
    const result = await callMcpTool(name, params.arguments, identity);
    return jsonRpc(id, toolResult(result));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Tool call failed.";
    return jsonRpc(id, {
      ...toolResult({ error: message }),
      isError: true,
    });
  }
}

export function GET(request: Request) {
  const invalidOrigin = originError(request);
  if (invalidOrigin) return invalidOrigin;
  return new Response("This stateless MCP endpoint does not offer an SSE stream.", {
    status: 405,
    headers: { Allow: "POST, GET, DELETE", "Cache-Control": "no-store" },
  });
}

export function DELETE(request: Request) {
  const invalidOrigin = originError(request);
  if (invalidOrigin) return invalidOrigin;
  return new Response(null, {
    status: 405,
    headers: { Allow: "POST, GET", "Cache-Control": "no-store" },
  });
}
