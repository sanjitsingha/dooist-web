import { randomUUID } from "node:crypto";

import { createAdminClient } from "@/lib/supabase/admin";
import {
  findOAuthClient,
  hashToken,
  matchesPkce,
  oauthError,
  oauthJson,
  randomToken,
  validateResource,
  validCodeVerifier,
} from "@/lib/mcp/oauth";

export const runtime = "nodejs";

const ACCESS_TOKEN_SECONDS = 60 * 60;
const REFRESH_TOKEN_SECONDS = 90 * 24 * 60 * 60;
const MAX_BODY_BYTES = 8_192;

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) {
    return oauthError("invalid_request", 415);
  }
  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
    return oauthError("invalid_request", 413);
  }
  const form = new URLSearchParams(rawBody);
  const clientId = form.get("client_id");
  if (!clientId || form.has("client_secret")) return oauthError("invalid_client", 401);

  let client;
  try {
    client = await findOAuthClient(clientId);
  } catch (error) {
    console.error("Could not validate ChatGPT OAuth token client:", error);
    return oauthError("server_error", 503);
  }
  if (!client) return oauthError("invalid_client", 401);

  try {
    const admin = createAdminClient();
    const grantType = form.get("grant_type");
    let userId: string;
    let scope: string;
    let resource: string;
    let tokenFamilyId: string;

    if (grantType === "authorization_code") {
      const code = form.get("code");
      const redirectUri = form.get("redirect_uri");
      const verifier = form.get("code_verifier");
      const requestedResource = form.get("resource");
      if (
        !code ||
        !redirectUri ||
        !verifier ||
        !validCodeVerifier(verifier) ||
        !requestedResource ||
        !client.redirect_uris.includes(redirectUri)
      ) {
        return oauthError("invalid_grant");
      }

      const { data: authorization, error } = await admin
        .from("mcp_oauth_codes")
        .select("*")
        .eq("code_hash", hashToken(code))
        .eq("client_id", clientId)
        .eq("redirect_uri", redirectUri)
        .gt("expires_at", new Date().toISOString())
        .maybeSingle();
      if (error) {
        console.error("Could not exchange ChatGPT OAuth authorization code:", error);
        return oauthError("server_error", 503);
      }
      if (
        !authorization ||
        authorization.resource !== requestedResource ||
        !validateResource(requestedResource) ||
        !matchesPkce(verifier, authorization.code_challenge)
      ) {
        return oauthError("invalid_grant");
      }
      const { data: consumed, error: consumeError } = await admin
        .from("mcp_oauth_codes")
        .delete()
        .eq("code_hash", authorization.code_hash)
        .eq("client_id", clientId)
        .gt("expires_at", new Date().toISOString())
        .select("code_hash")
        .maybeSingle();
      if (consumeError) {
        console.error("Could not consume ChatGPT OAuth authorization code:", consumeError);
        return oauthError("server_error", 503);
      }
      if (!consumed) return oauthError("invalid_grant");

      userId = authorization.user_id;
      scope = authorization.scope;
      resource = authorization.resource;
      tokenFamilyId = randomUUID();
    } else if (grantType === "refresh_token") {
      const refreshToken = form.get("refresh_token");
      const requestedResource = form.get("resource");
      if (!refreshToken || !requestedResource) return oauthError("invalid_grant");

      const { data: previous, error } = await admin
        .from("mcp_oauth_refresh_tokens")
        .select("*")
        .eq("token_hash", hashToken(refreshToken))
        .eq("client_id", clientId)
        .gt("expires_at", new Date().toISOString())
        .maybeSingle();
      if (error) {
        console.error("Could not rotate ChatGPT OAuth refresh token:", error);
        return oauthError("server_error", 503);
      }
      if (
        !previous ||
        previous.resource !== requestedResource ||
        !validateResource(requestedResource) ||
        (form.has("scope") && form.get("scope") !== previous.scope)
      ) {
        return oauthError("invalid_grant");
      }
      const { error: expiredAccessError } = await admin
        .from("mcp_oauth_access_tokens")
        .delete()
        .eq("token_family_id", previous.token_family_id)
        .lt("expires_at", new Date().toISOString());
      if (expiredAccessError) {
        console.error("Could not clean expired ChatGPT access tokens:", expiredAccessError);
        return oauthError("server_error", 503);
      }
      const { data: consumed, error: consumeError } = await admin
        .from("mcp_oauth_refresh_tokens")
        .delete()
        .eq("token_hash", previous.token_hash)
        .eq("client_id", clientId)
        .gt("expires_at", new Date().toISOString())
        .select("token_hash")
        .maybeSingle();
      if (consumeError) {
        console.error("Could not rotate ChatGPT OAuth refresh token:", consumeError);
        return oauthError("server_error", 503);
      }
      if (!consumed) return oauthError("invalid_grant");

      userId = previous.user_id;
      scope = previous.scope;
      resource = previous.resource;
      tokenFamilyId = previous.token_family_id;
    } else {
      return oauthError("unsupported_grant_type");
    }

    const accessToken = randomToken();
    const refreshToken = randomToken();
    const now = Date.now();
    const accessExpiry = new Date(now + ACCESS_TOKEN_SECONDS * 1000).toISOString();
    const refreshExpiry = new Date(now + REFRESH_TOKEN_SECONDS * 1000).toISOString();

    const { error: accessError } = await admin.from("mcp_oauth_access_tokens").insert({
      token_hash: hashToken(accessToken),
      token_family_id: tokenFamilyId,
      client_id: clientId,
      user_id: userId,
      scope,
      resource,
      expires_at: accessExpiry,
    });
    if (accessError) {
      console.error("Could not save ChatGPT OAuth access token:", accessError);
      return oauthError("server_error", 503);
    }

    const { error: refreshError } = await admin.from("mcp_oauth_refresh_tokens").insert({
      token_hash: hashToken(refreshToken),
      token_family_id: tokenFamilyId,
      client_id: clientId,
      user_id: userId,
      scope,
      resource,
      expires_at: refreshExpiry,
    });
    if (refreshError) {
      console.error("Could not save ChatGPT OAuth refresh token:", refreshError);
      await admin
        .from("mcp_oauth_access_tokens")
        .delete()
        .eq("token_hash", hashToken(accessToken));
      return oauthError("server_error", 503);
    }

    return oauthJson({
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: ACCESS_TOKEN_SECONDS,
      refresh_token: refreshToken,
      scope,
    });
  } catch (error) {
    console.error("ChatGPT OAuth token service failed:", error);
    return oauthError("server_error", 503);
  }
}
