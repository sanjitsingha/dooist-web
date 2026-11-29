# ChatGPT integration (developer testing)

Dooist exposes a remote MCP server at `https://dooist-ten.vercel.app/mcp`. Each ChatGPT connection
uses OAuth to sign in to a Dooist account with the existing Google or email/password login. The
user must approve access in Dooist.

## Deploy requirements

1. Apply `supabase/migrations/20261130000000_chatgpt_mcp_oauth.sql` to the Supabase project used by
   Dooist.
2. Set these server-side environment variables in Vercel:
   - `SUPABASE_SERVICE_ROLE_KEY`: the Supabase service-role key. Keep it server-only; never use a
     `NEXT_PUBLIC_` name or expose it in browser code.
   - `CHATGPT_MCP_BASE_URL=https://dooist-ten.vercel.app`
3. Deploy the application.
4. Confirm the metadata endpoints respond:
   - `/.well-known/oauth-protected-resource`
   - `/.well-known/oauth-authorization-server`

The OAuth tables deny access to `anon` and `authenticated`; only the server-side service role uses
them. Todo queries still filter by the user ID from the OAuth grant.

## Add the app in ChatGPT developer mode

Enable developer mode in ChatGPT, create a custom app/connector, and set its MCP server URL to
`https://dooist-ten.vercel.app/mcp`. ChatGPT registers an OAuth client, then redirects the user to
Dooist to sign in and approve `todos:read` and `todos:write`.

The Settings integration link opens ChatGPT and shows this URL for testing. A developer-mode
connector is only available to ChatGPT accounts where it has been manually added. A one-click
connection for all Dooist users requires publishing/allowlisting the app through ChatGPT; this
repository change alone cannot publish it.

## Tools and deletion

The server supports listing and searching active todos, listing recently deleted todos, creating
and updating todos, completing/reopening, soft-deleting, and restoring. Soft-deleted todos remain
restorable for 30 days.

The `soft_delete_todo` tool is marked destructive, requires `confirm: true`, and instructs ChatGPT
to ask before calling it. MCP does not provide the server with a cryptographically verifiable
signal that a human clicked a confirmation button; for mandatory app-enforced approval, deletion
must instead be queued for confirmation inside Dooist.
