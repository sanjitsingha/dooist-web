import { createAdminClient } from "@/lib/supabase/admin";
import { hashToken, oauthError, oauthJson } from "@/lib/mcp/oauth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) {
    return oauthError("invalid_request", 415);
  }
  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > 8_192) {
    return oauthError("invalid_request", 413);
  }
  const form = new URLSearchParams(rawBody);
  const token = form.get("token");
  const clientId = form.get("client_id");
  if (!token || !clientId) return oauthError("invalid_request");

  try {
    const admin = createAdminClient();
    const hash = hashToken(token);
    const { data: accessToken, error: accessLookupError } = await admin
      .from("mcp_oauth_access_tokens")
      .select("token_family_id")
      .eq("token_hash", hash)
      .eq("client_id", clientId)
      .maybeSingle();
    if (accessLookupError) {
      console.error("Could not look up ChatGPT OAuth token:", accessLookupError);
      return oauthError("server_error", 503);
    }

    let tokenFamilyId = accessToken?.token_family_id ?? null;
    if (!tokenFamilyId) {
      const { data: refreshToken, error: refreshLookupError } = await admin
        .from("mcp_oauth_refresh_tokens")
        .select("token_family_id")
        .eq("token_hash", hash)
        .eq("client_id", clientId)
        .maybeSingle();
      if (refreshLookupError) {
        console.error("Could not look up ChatGPT OAuth refresh token:", refreshLookupError);
        return oauthError("server_error", 503);
      }
      tokenFamilyId = refreshToken?.token_family_id ?? null;
    }
    if (tokenFamilyId) {
      const [access, refresh] = await Promise.all([
        admin
          .from("mcp_oauth_access_tokens")
          .delete()
          .eq("token_family_id", tokenFamilyId)
          .eq("client_id", clientId),
        admin
          .from("mcp_oauth_refresh_tokens")
          .delete()
          .eq("token_family_id", tokenFamilyId)
          .eq("client_id", clientId),
      ]);
      if (access.error || refresh.error) {
        console.error("Could not revoke ChatGPT OAuth token family:", access.error ?? refresh.error);
        return oauthError("server_error", 503);
      }
    }
  } catch (error) {
    console.error("ChatGPT OAuth token revocation failed:", error);
    return oauthError("server_error", 503);
  }
  return oauthJson({});
}
