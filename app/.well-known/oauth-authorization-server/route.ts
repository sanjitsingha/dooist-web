import { getMcpBaseUrl, MCP_SCOPES } from "@/lib/mcp/config";

export const runtime = "nodejs";

export function GET() {
  const baseUrl = getMcpBaseUrl();
  return Response.json(
    {
      issuer: baseUrl,
      authorization_response_iss_parameter_supported: true,
      authorization_endpoint: `${baseUrl}/oauth/authorize`,
      token_endpoint: `${baseUrl}/oauth/token`,
      registration_endpoint: `${baseUrl}/oauth/register`,
      revocation_endpoint: `${baseUrl}/oauth/revoke`,
      token_endpoint_auth_methods_supported: ["none"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      response_types_supported: ["code"],
      code_challenge_methods_supported: ["S256"],
      scopes_supported: MCP_SCOPES,
      client_id_metadata_document_supported: false,
    },
    { headers: { "Cache-Control": "public, max-age=300" } },
  );
}
