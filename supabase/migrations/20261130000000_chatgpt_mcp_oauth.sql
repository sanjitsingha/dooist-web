create table if not exists public.mcp_oauth_clients (
  id text primary key,
  name text not null,
  redirect_uris text[] not null,
  created_at timestamptz not null default now()
);

create table if not exists public.mcp_oauth_codes (
  code_hash text primary key,
  client_id text not null references public.mcp_oauth_clients(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  redirect_uri text not null,
  code_challenge text not null,
  scope text not null,
  resource text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists public.mcp_oauth_access_tokens (
  token_hash text primary key,
  token_family_id uuid not null,
  client_id text not null references public.mcp_oauth_clients(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  scope text not null,
  resource text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists public.mcp_oauth_refresh_tokens (
  token_hash text primary key,
  token_family_id uuid not null,
  client_id text not null references public.mcp_oauth_clients(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  scope text not null,
  resource text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists mcp_oauth_codes_expires_at_idx
  on public.mcp_oauth_codes (expires_at);
create index if not exists mcp_oauth_access_tokens_expires_at_idx
  on public.mcp_oauth_access_tokens (expires_at);
create index if not exists mcp_oauth_refresh_tokens_expires_at_idx
  on public.mcp_oauth_refresh_tokens (expires_at);
create index if not exists mcp_oauth_access_tokens_user_id_idx
  on public.mcp_oauth_access_tokens (user_id);
create index if not exists mcp_oauth_refresh_tokens_user_id_idx
  on public.mcp_oauth_refresh_tokens (user_id);
create index if not exists mcp_oauth_access_tokens_family_idx
  on public.mcp_oauth_access_tokens (client_id, token_family_id);
create index if not exists mcp_oauth_refresh_tokens_family_idx
  on public.mcp_oauth_refresh_tokens (client_id, token_family_id);

comment on table public.mcp_oauth_clients is
  'Public OAuth client metadata for ChatGPT MCP connections; never contains client secrets.';
comment on table public.mcp_oauth_codes is
  'Short-lived, hashed OAuth authorization codes used by the ChatGPT MCP integration.';
comment on table public.mcp_oauth_access_tokens is
  'Hashed, short-lived OAuth access tokens for ChatGPT MCP connections.';
comment on table public.mcp_oauth_refresh_tokens is
  'Hashed, rotating OAuth refresh tokens for ChatGPT MCP connections.';

alter table public.mcp_oauth_clients enable row level security;
alter table public.mcp_oauth_codes enable row level security;
alter table public.mcp_oauth_access_tokens enable row level security;
alter table public.mcp_oauth_refresh_tokens enable row level security;

revoke all on public.mcp_oauth_clients from public, anon, authenticated;
revoke all on public.mcp_oauth_codes from public, anon, authenticated;
revoke all on public.mcp_oauth_access_tokens from public, anon, authenticated;
revoke all on public.mcp_oauth_refresh_tokens from public, anon, authenticated;

grant all on public.mcp_oauth_clients to service_role;
grant all on public.mcp_oauth_codes to service_role;
grant all on public.mcp_oauth_access_tokens to service_role;
grant all on public.mcp_oauth_refresh_tokens to service_role;
