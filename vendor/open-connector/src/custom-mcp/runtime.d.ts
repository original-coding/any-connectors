import type { ActionDefinition, ActionExecutor, ResolvedCredential } from "../core/types.ts";
import type { McpToolOptions } from "../providers/mcp-tools.ts";
import type { CustomMcpRecord } from "./definition.ts";
export declare function mcpConnectionOptions(record: CustomMcpRecord, credential?: ResolvedCredential, signal?: AbortSignal): McpToolOptions;
/** Read and validate the complete snapshot before publishing any tool. */
export declare function discoverMcpActions(record: CustomMcpRecord, credential?: ResolvedCredential, signal?: AbortSignal): Promise<ActionDefinition[]>;
export declare function createMcpActionExecutor(record: CustomMcpRecord, action: ActionDefinition): ActionExecutor;
