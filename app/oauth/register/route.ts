import { randomToken, isAllowedRedirectUri, oauthError, oauthJson } from "@/lib/mcp/oauth";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

type RegistrationRequest = {
  client_name?: unknown;
  redirect_uris?: unknown;
  token_endpoint_auth_method?: unknown;
  grant_types?: unknown;
  response_types?: unknown;
};

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return oauthError("invalid_client_metadata", 415);
  }
  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > 16_384) {
    return oauthError("invalid_client_metadata", 413);
  }

  let body: RegistrationRequest;
  try {
    body = JSON.parse(rawBody) as RegistrationRequest;
  } catch {
    return oauthError("invalid_client_metadata");
  }

  const redirectUris = body.redirect_uris;
  if (
    !Array.isArray(redirectUris) ||
    redirectUris.length < 1 ||
    redirectUris.length > 10 ||
    !redirectUris.every(
      (uri): uri is string => typeof uri === "string" && isAllowedRedirectUri(uri),
    ) ||
    new Set(redirectUris).size !== redirectUris.length
  ) {
    return oauthError("invalid_redirect_uri");
  }
  if (body.token_endpoint_auth_method && body.token_endpoint_auth_method !== "none") {
    return oauthError("invalid_client_metadata");
  }
  if (
    body.grant_types &&
    (!Array.isArray(body.grant_types) ||
      !body.grant_types.every((grant) =>
        ["authorization_code", "refresh_token"].includes(String(grant)),
      ))
  ) {
    return oauthError("invalid_client_metadata");
  }
  if (
    body.response_types &&
    (!Array.isArray(body.response_types) ||
      !body.response_types.every((type) => type === "code"))
  ) {
    return oauthError("invalid_client_metadata");
  }

  const id = randomToken(32);
  const clientName =
    typeof body.client_name === "string" && body.client_name.trim()
      ? body.client_name.trim().slice(0, 100)
      : "ChatGPT";
  try {
    const { error } = await createAdminClient().from("mcp_oauth_clients").insert({
      id,
      name: clientName,
      redirect_uris: redirectUris,
    });
    if (error) {
      console.error("Could not register ChatGPT OAuth client:", error);
      return oauthError("server_error", 503);
    }
  } catch (error) {
    console.error("ChatGPT OAuth client registration failed:", error);
    return oauthError("server_error", 500);
  }

  return oauthJson(
    {
      client_id: id,
      client_name: clientName,
      redirect_uris: redirectUris,
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    },
    201,
  );
}
