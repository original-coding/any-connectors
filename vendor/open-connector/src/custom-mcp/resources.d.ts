import type { ConnectionService } from "../connection-service.ts";
import type { ActionPolicySnapshot } from "../core/action-policy.ts";
import type { CustomMcpRecord } from "./definition.ts";
import type { ReadResourceResult, Resource, ResourceTemplateType } from "@modelcontextprotocol/client";
export interface CustomMcpResourceScope {
    records: readonly CustomMcpRecord[];
    connections: ConnectionService;
    policy: ActionPolicySnapshot;
    signal?: AbortSignal;
}
export declare class CustomMcpResourceAccessError extends Error {
    readonly code: "invalid_uri" | "not_found" | "forbidden";
    constructor(code: "invalid_uri" | "not_found" | "forbidden", message: string);
}
/** List resources from every enabled custom MCP service the caller can access. */
export declare function listCustomMcpResources(scope: CustomMcpResourceScope): Promise<Resource[]>;
/** List resource templates from every enabled custom MCP service the caller can access. */
export declare function listCustomMcpResourceTemplates(scope: CustomMcpResourceScope): Promise<ResourceTemplateType[]>;
/** Forward one namespaced resource read to the upstream connection that owns it. */
export declare function readCustomMcpResource(scope: CustomMcpResourceScope, namespacedUri: string): Promise<ReadResourceResult>;
