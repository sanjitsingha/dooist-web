import { NextResponse, type NextRequest } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  authorizationResponse,
  canonicalResource,
  findOAuthClient,
  getMcpBaseUrl,
  hashToken,
  isAllowedRedirectUri,
  matchesPkce,
  parseScopes,
  randomToken,
  validCodeChallenge,
} from "@/lib/mcp/oauth";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const originHeader = request.headers.get("origin");
  const referer = request.headers.get("referer");
  let origin = originHeader;
  if (!origin && referer) {
    try {
      origin = new URL(referer).origin;
    } catch {
      origin = null;
    }
  }
  if (origin !== getMcpBaseUrl()) {
    return new Response("Forbidden.", { status: 403 });
  }
  if (!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) {
    return new Response("Invalid request.", { status: 415 });
  }
  const rawForm = await request.text();
  if (new TextEncoder().encode(rawForm).byteLength > 8_192) {
    return new Response("Request is too large.", { status: 413 });
  }
  const form = new URLSearchParams(rawForm);
  const responseType = String(form.get("response_type") ?? "");
  const clientId = String(form.get("client_id") ?? "");
  const redirectUri = String(form.get("redirect_uri") ?? "");
  const challenge = String(form.get("code_challenge") ?? "");
  const challengeMethod = String(form.get("code_challenge_method") ?? "");
  const state = String(form.get("state") ?? "");
  const stateProvided = form.has("state");
  const resource = String(form.get("resource") ?? "");
  const scopeParam = String(form.get("scope") ?? "");
  const decision = String(form.get("decision") ?? "");
  const scopes = parseScopes(scopeParam, true);

  if (
    responseType !== "code" ||
    !clientId ||
    !isAllowedRedirectUri(redirectUri) ||
    !validCodeChallenge(challenge) ||
    challengeMethod !== "S256" ||
    !scopes ||
    resource !== canonicalResource() ||
    state.length > 1024 ||
    !["approve", "deny"].includes(decision)
  ) {
    return new Response("Invalid OAuth authorization request.", { status: 400 });
  }

  let client;
  try {
    client = await findOAuthClient(clientId);
  } catch (error) {
    console.error("Could not validate ChatGPT OAuth approval:", error);
    return new Response("OAuth service unavailable.", { status: 503 });
  }
  if (!client || !client.redirect_uris.includes(redirectUri)) {
    return new Response("Unknown OAuth client or redirect URI.", { status: 400 });
  }
  const authorizationError = (error: string) =>
    authorizationResponse(redirectUri, {
      error,
      ...(stateProvided ? { state } : {}),
      iss: getMcpBaseUrl(),
    });

  const supabase = await createClient();
  const { data: authData } = await supabase.auth.getClaims();
  const userId = authData?.claims?.sub;
  if (typeof userId !== "string") {
    const authorize = new URL("/oauth/authorize", getMcpBaseUrl());
    authorize.searchParams.set("response_type", "code");
    authorize.searchParams.set("client_id", clientId);
    authorize.searchParams.set("redirect_uri", redirectUri);
    authorize.searchParams.set("code_challenge", challenge);
    authorize.searchParams.set("code_challenge_method", "S256");
    authorize.searchParams.set("resource", resource);
    authorize.searchParams.set("scope", scopeParam);
    if (stateProvided) authorize.searchParams.set("state", state);
    const login = new URL("/login", getMcpBaseUrl());
    login.searchParams.set("next", `${authorize.pathname}${authorize.search}`);
    return NextResponse.redirect(login, 303);
  }

  if (decision === "deny") {
    return authorizationResponse(redirectUri, {
      error: "access_denied",
      ...(stateProvided ? { state } : {}),
      iss: getMcpBaseUrl(),
    });
  }

  const code = randomToken();
  try {
    const { error } = await createAdminClient()
      .from("mcp_oauth_codes")
      .insert({
        code_hash: hashToken(code),
        client_id: clientId,
        user_id: userId,
        redirect_uri: redirectUri,
        code_challenge: challenge,
        scope: scopes.join(" "),
        resource,
        expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      });
    if (error) {
      console.error("Could not save ChatGPT OAuth authorization code:", error);
      return authorizationError("server_error");
    }
  } catch (error) {
    console.error("ChatGPT OAuth authorization failed:", error);
    return authorizationError("server_error");
  }

  return authorizationResponse(redirectUri, {
    code,
    ...(stateProvided ? { state } : {}),
    iss: getMcpBaseUrl(),
  });
}
