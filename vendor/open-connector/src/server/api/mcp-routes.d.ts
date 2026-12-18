import type { CatalogStore } from "../../catalog-store.ts";
import type { ConnectionService } from "../../connection-service.ts";
import type { ActionPolicySnapshot } from "../../core/action-policy.ts";
import type { ActionSearchIndexProvider } from "../../core/action-search.ts";
import type { CustomMcpService } from "../../custom-mcp/service.ts";
import type * as McpRuntime from "../../mcp.ts";
import type { ActionRunner } from "../actions/action-runner.ts";
import type { McpOutputMode } from "../mcp-settings.ts";
import type { Context } from "hono";
import { Hono } from "hono";
export type McpModule = typeof McpRuntime;
export declare function loadMcpModule(): Promise<McpModule>;
interface McpRoutesOptions {
    catalog: CatalogStore;
    customMcp?: CustomMcpService;
    connections: ConnectionService;
    actions: ActionRunner;
    actionSearch: ActionSearchIndexProvider;
    outputMode?: McpOutputMode;
    getPolicySnapshot: (context: Context) => Promise<ActionPolicySnapshot>;
}
/** MCP transport and tool discovery routes. */
export declare function createMcpRoutes({ catalog, customMcp, connections, actions, actionSearch, outputMode, getPolicySnapshot, }: McpRoutesOptions): Hono;
export {};
