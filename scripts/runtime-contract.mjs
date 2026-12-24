// Shared target-runtime contract used by scripts and tests.
//
// Keep these constants in one place so provider pruning, runtime measurement,
// acceptance checks and tests cannot drift apart: KEEP providers, the four MCP
// tools, the trimmed OpenAPI path set and the wording that must not reappear in
// the agent-facing surface.

/** Built-in optional providers shipped with the trimmed runtime. */
export const KEEP_PROVIDERS = ["github", "gitlab", "hackernews", "wecom_bot", "wecom_mcp"];

/** MCP tools exposed by the minimal runtime, in tool-list order. */
export const MCP_TOOLS = ["list_apps", "search_actions", "get_action_guide", "execute_action"];

/** Wording from removed multi-connection/policy/audit capabilities that must not leak back. */
export const MCP_BANNED = /list_connections|connectionName|redactInputPaths|executionId|auditPersisted|remoteExecutionId|Execution Policy|\bpolicy\b|multiple accounts|named connection|connection grants/i;

/** Target OpenAPI path set (23 paths). */
export const OPENAPI_PATHS = [
  "/health",
  "/v1/health",
  "/v1/providers",
  "/v1/providers/{service}/setup",
  "/v1/actions",
  "/v1/actions/search",
  "/v1/actions/{actionId}",
  "/api/providers",
  "/api/providers/{service}",
  "/api/actions",
  "/api/actions/search",
  "/api/actions/{actionId}",
  "/api/actions/{actionId}/agent.md",
  "/api/connections",
  "/api/connections/{service}",
  "/api/oauth/configs",
  "/api/oauth/configs/{service}",
  "/api/oauth/authorizations",
  "/api/custom-mcp",
  "/api/custom-mcp/{service}",
  "/api/custom-mcp/{service}/sync",
  "/mcp",
  "/mcp/tools",
];

/** HTTP methods documented by the trimmed OpenAPI document for each path. */
export const OPENAPI_PATH_METHODS = {
  "/health": ["get"],
  "/v1/health": ["get"],
  "/v1/providers": ["get"],
  "/v1/providers/{service}/setup": ["get"],
  "/v1/actions": ["get"],
  "/v1/actions/search": ["get"],
  "/v1/actions/{actionId}": ["get", "post"],
  "/api/providers": ["get"],
  "/api/providers/{service}": ["get"],
  "/api/actions": ["get"],
  "/api/actions/search": ["get"],
  "/api/actions/{actionId}": ["get"],
  "/api/actions/{actionId}/agent.md": ["get"],
  "/api/connections": ["get"],
  "/api/connections/{service}": ["put", "delete"],
  "/api/oauth/configs": ["get"],
  "/api/oauth/configs/{service}": ["put", "delete"],
  "/api/oauth/authorizations": ["post"],
  "/api/custom-mcp": ["get", "post"],
  "/api/custom-mcp/{service}": ["get", "patch", "delete"],
  "/api/custom-mcp/{service}/sync": ["post"],
  "/mcp": ["post"],
  "/mcp/tools": ["get"],
};

/** Runtime service identifier grammar (see core/provider-id.js and custom-mcp/service.js). */
export const SERVICE_ID = /^[a-z0-9_-]{1,100}$/;

/** Runtime action identifier grammar: `<service>.<tool>`. */
export const ACTION_ID = /^[a-z0-9_-]{1,100}\.[A-Za-z0-9_.-]{1,128}$/;
