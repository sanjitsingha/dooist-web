import { NextResponse, type NextRequest } from "next/server";

import { safeInternalPath } from "@/lib/safeRedirect";
import { createClient } from "@/lib/supabase/server";
import {
  authorizationResponse,
  canonicalResource,
  findOAuthClient,
  getMcpBaseUrl,
  isAllowedRedirectUri,
  parseScopes,
  validCodeChallenge,
} from "@/lib/mcp/oauth";

export const runtime = "nodejs";

function invalidRequest(message: string) {
  return new Response(message, {
    status: 400,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const clientId = params.get("client_id");
  const redirectUri = params.get("redirect_uri");
  if (!clientId || !redirectUri || !isAllowedRedirectUri(redirectUri)) {
    return invalidRequest("Invalid OAuth redirect URI.");
  }

  let client;
  try {
    client = await findOAuthClient(clientId);
  } catch (error) {
    console.error("Could not look up ChatGPT OAuth client:", error);
    return new Response("OAuth service unavailable.", { status: 503 });
  }
  if (!client || !client.redirect_uris.includes(redirectUri)) {
    return invalidRequest("Unknown OAuth client or redirect URI.");
  }

  const state = params.get("state");
  const failAuthorization = (error: string) =>
    authorizationResponse(redirectUri, {
      error,
      ...(state !== null && state.length <= 1024 ? { state } : {}),
      iss: getMcpBaseUrl(),
    });
  const challenge = params.get("code_challenge");
  const resource = params.get("resource");
  const scopes = parseScopes(params.get("scope"), true);
  if (
    params.get("response_type") !== "code" ||
    !challenge ||
    !validCodeChallenge(challenge) ||
    params.get("code_challenge_method") !== "S256" ||
    !scopes ||
    !resource ||
    resource !== canonicalResource() ||
    (state !== null && state.length > 1024)
  ) {
    let error = scopes ? "invalid_request" : "invalid_scope";
    if (resource && resource !== canonicalResource()) error = "invalid_target";
    return failAuthorization(error);
  }

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const target = new URL("/oauth/consent", getMcpBaseUrl());
  for (const [key, value] of params) target.searchParams.append(key, value);

  if (!data?.claims) {
    const login = new URL("/login", getMcpBaseUrl());
    login.searchParams.set("next", safeInternalPath(`${target.pathname}${target.search}`) ?? "/");
    return NextResponse.redirect(login);
  }

  return NextResponse.redirect(target);
}
