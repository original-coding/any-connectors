import type { CatalogStore } from "./catalog-store.ts";
import type { ConnectionService } from "./connection-service.ts";
import type { ActionPolicySnapshot } from "./core/action-policy.ts";
import type { ActionSearchIndexProvider } from "./core/action-search.ts";
import type { CustomMcpRecord } from "./custom-mcp/definition.ts";
import type { ActionRunner } from "./server/actions/action-runner.ts";
import type { McpOutputMode } from "./server/mcp-settings.ts";
import type { RuntimeGrant } from "./server/storage/runtime-token-service.ts";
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
    /** Custom MCP records visible to this request, when Resource passthrough is available. */
    customMcpRecords?: () => readonly CustomMcpRecord[];
    runtimeGrant?: RuntimeGrant;
    signal?: AbortSignal;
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
 * Return the fixed discovery-oriented MCP tool list.
 *
 * The local runtime can contain hundreds of provider actions, so MCP exposes a
 * small set of search/read/execute tools instead of one tool per provider
 * action.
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
