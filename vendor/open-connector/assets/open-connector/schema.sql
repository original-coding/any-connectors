-- Minimal runtime schema: one default connection per provider, OAuth client
-- configuration and pending state, connection retirement fence, and custom MCP
-- services with their tool snapshots. No multi-connection, run audit, policy,
-- token, trigger, marketplace, SaaS or connection-request tables.
create table if not exists connections (
  service text primary key,
  id text not null unique,
  revision text not null,
  value text not null,
  updated_at text not null,
  health_checked_at text,
  health_error text
);

create table if not exists connection_retirements (
  service text primary key,
  generation text not null
);

create table if not exists oauth_client_configs (
  service text primary key,
  value text not null,
  updated_at text not null
);

create table if not exists oauth_states (
  state text primary key,
  value text not null,
  created_at text not null,
  service text not null
);

create table if not exists custom_mcp (
  service text primary key,
  name_key text not null,
  display_name text not null,
  endpoint text not null,
  transport text not null,
  allow_loopback integer not null default 0,
  auth_json text not null,
  enabled integer not null,
  actions_json text not null,
  last_synced_at text,
  sync_error text,
  revision text not null
);
