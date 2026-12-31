-- Minimal runtime schema: named connections per provider, OAuth client
-- configuration and pending state, connection retirement fence, and custom MCP
-- services with their tool snapshots. No run audit, policy, token, trigger,
-- marketplace, SaaS or connection-request tables.
create table if not exists connections (
  id text primary key,
  revision text not null,
  service text not null,
  connection_name text not null,
  value text not null,
  updated_at text not null,
  enabled integer not null default 1,
  is_default integer not null default 0,
  health_checked_at text,
  health_error text,
  unique (service, connection_name)
);

create table if not exists connection_retirements (
  service text not null,
  connection_name text not null,
  generation text not null,
  primary key (service, connection_name)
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
  service text not null,
  connection_name text not null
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
