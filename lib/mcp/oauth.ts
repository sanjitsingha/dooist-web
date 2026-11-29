import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import type { McpOAuthClientRow } from "@/lib/database.types";
import { createAdminClient } from "@/lib/supabase/admin";

import { getMcpBaseUrl, MCP_RESOURCE_PATH, MCP_SCOPES } from "./config";

export { getMcpBaseUrl };

export type McpOAuthScope = (typeof MCP_SCOPES)[number];

export function randomToken(bytes = 32) {
  return randomBytes(bytes).toString("base64url");
}

export function hashToken(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function matchesPkce(verifier: string, challenge: string) {
  const actual = createHash("sha256").update(verifier).digest("base64url");
  const actualBuffer = Buffer.from(actual);
  const expectedBuffer = Buffer.from(challenge);
  return (
    actualBuffer.length === expectedBuffer.length &&
    timingSafeEqual(actualBuffer, expectedBuffer)
  );
}

export function parseScopes(
  value: string | null | undefined,
  defaultToAll = false,
): McpOAuthScope[] | null {
  if (!value?.trim()) return defaultToAll ? [...MCP_SCOPES] : null;
  const scopes = [...new Set(value.trim().split(/\s+/))];
  if (scopes.some((scope) => !MCP_SCOPES.includes(scope as McpOAuthScope))) return null;
  return scopes as McpOAuthScope[];
}

export function canonicalResource() {
  return `${getMcpBaseUrl()}${MCP_RESOURCE_PATH}`;
}

export function validateResource(value: string | null) {
  return value === canonicalResource();
}

export async function findOAuthClient(clientId: string): Promise<McpOAuthClientRow | null> {
  const { data, error } = await createAdminClient()
    .from("mcp_oauth_clients")
    .select("*")
    .eq("id", clientId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export function isAllowedRedirectUri(uri: string) {
  try {
    const url = new URL(uri);
    return (
      url.protocol === "https:" &&
      url.origin === "https://chatgpt.com" &&
      (url.pathname === "/connector_platform_oauth_redirect" ||
        /^\/connector\/oauth\/[A-Za-z0-9_-]+$/.test(url.pathname)) &&
      !url.search &&
      !url.hash &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

export function validCodeChallenge(value: string) {
  return /^[A-Za-z0-9_-]{43,128}$/.test(value);
}

export function validCodeVerifier(value: string) {
  return /^[A-Za-z0-9._~-]{43,128}$/.test(value);
}

export function oauthJson(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      Pragma: "no-cache",
    },
  });
}

export function oauthError(error: string, status = 400) {
  return oauthJson({ error }, status);
}

export function authorizationResponse(
  redirectUri: string,
  params: Record<string, string>,
) {
  const target = new URL(redirectUri);
  for (const [key, value] of Object.entries(params)) target.searchParams.set(key, value);
  return new Response(null, {
    status: 302,
    headers: {
      Location: target.toString(),
      "Cache-Control": "no-store",
      Pragma: "no-cache",
    },
  });
}
