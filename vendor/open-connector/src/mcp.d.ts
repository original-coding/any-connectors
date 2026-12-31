import type { CatalogStore } from "./catalog-store.ts";
import type { ConnectionService } from "./connection-service.ts";
import type { ActionPolicySnapshot } from "./core/action-policy.ts";
import type { ActionSearchIndexProvider } from "./core/action-search.ts";
import type { ActionRunner } from "./server/actions/action-runner.ts";
import type { McpOutputMode } from "./server/mcp-settings.ts";
import { McpServer } from "@modelcontextprotocol/server";
/**
 * Dependencies required by the local MCP server.
 */
export interface IMcpServerOptions {
    catalog: CatalogStore;
    connections: ConnectionService;
    actions: ActionRunner;
    actionSearch?: ActionSearchIndexProvider;
    outputMode?: McpOutputMode;
    getPolicySnapshot(): Promise<ActionPolicySnapshot>;
    signal?: AbortSignal;
    /** Host application version reported in MCP initialize serverInfo. */
    mcpServerVersion?: string;
}
/**
 * Compact tool descriptor used by HTTP previews and docs.
 */
export interface IMcpToolSummary {
    name: string;
    title: string;
    description: string;
}
/**
 * Return the fixed five-tool MCP tool list: list_apps, list_connections, search_actions,
 * get_action_guide and execute_action.
 */
export declare function listMcpToolSummaries(): IMcpToolSummary[];
/**
 * Create a stateless MCP server instance for one Streamable HTTP request.
 */
export declare function createMcpServer(options: IMcpServerOptions): McpServer;
/**
 * Serve one Streamable HTTP MCP request statelessly: a fresh server per request, JSON responses, closed afterwards.
 */
export declare function handleMcpRequest(request: Request, options: IMcpServerOptions): Promise<Response>;
