const DEFAULT_BASE_URL = "https://dooist-ten.vercel.app";

export function getMcpBaseUrl() {
  const value = process.env.CHATGPT_MCP_BASE_URL ?? DEFAULT_BASE_URL;
  const url = new URL(value);
  if (
    (url.protocol !== "https:" && process.env.NODE_ENV === "production") ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error("CHATGPT_MCP_BASE_URL must be an HTTPS origin without a path.");
  }
  return url.origin;
}

export const MCP_RESOURCE_PATH = "/mcp";
export const MCP_SCOPES = ["todos:read", "todos:write"] as const;
export const MCP_PROTOCOL_VERSION = "2025-11-25";
