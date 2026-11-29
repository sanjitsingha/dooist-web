import { getMcpBaseUrl, MCP_RESOURCE_PATH, MCP_SCOPES } from "@/lib/mcp/config";

export const runtime = "nodejs";

export function GET() {
  const baseUrl = getMcpBaseUrl();
  return Response.json(
    {
      resource: `${baseUrl}${MCP_RESOURCE_PATH}`,
      authorization_servers: [baseUrl],
      scopes_supported: MCP_SCOPES,
    },
    { headers: { "Cache-Control": "public, max-age=300" } },
  );
}
