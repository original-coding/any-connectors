import type { McpHttpTransport, McpProtocolVersion } from "./mcp-client.ts";
import type { ProviderFetch } from "./provider-runtime.ts";
import type { ReadResourceResult, Resource, ResourceTemplateType, Tool, ToolAnnotations } from "@modelcontextprotocol/client";
import { Client } from "@modelcontextprotocol/client";
export type McpClientToolResult = Awaited<ReturnType<Client["callTool"]>>;
export interface McpToolSummary {
    name: string;
    description?: string;
    annotations?: ToolAnnotations;
    inputSchema: Record<string, unknown>;
    outputSchema?: Record<string, unknown>;
    metadata?: Record<string, unknown>;
}
interface McpToolListOptions {
    service: string;
    signal?: AbortSignal;
    requestTimeoutMs?: number;
    toolListMaxBytes?: number;
    toolListMaxPages?: number;
    toolListMaxTools?: number;
    toolListTimeoutMs?: number;
}
export interface McpToolOptions extends McpToolListOptions {
    transport?: McpHttpTransport;
    protocolVersion?: McpProtocolVersion;
    endpoint: string;
    fetcher?: ProviderFetch;
    headers?: Record<string, string>;
    redirect?: RequestRedirect;
    terminateSession?: boolean;
    maxResponseBytes?: number;
}
export declare function withMcpToolClient<T>(input: McpToolOptions, run: (client: Client) => Promise<T>): Promise<T>;
interface ListMcpToolsOptions {
    includeMetadata?: boolean;
    includeOutputSchema?: boolean;
    includeAnnotations?: boolean;
}
export declare function listMcpTools(input: McpToolOptions, options?: ListMcpToolsOptions): Promise<McpToolSummary[]>;
/** List every resource the upstream advertises, without reading any resource body. */
export declare function listMcpResources(input: McpToolOptions): Promise<Resource[]>;
/** List every resource template the upstream advertises. */
export declare function listMcpResourceTemplates(input: McpToolOptions): Promise<ResourceTemplateType[]>;
interface ReadMcpResourceOptions extends McpToolOptions {
    uri: string;
}
/** Read one upstream resource by its upstream URI. */
export declare function readMcpResource(input: ReadMcpResourceOptions): Promise<ReadResourceResult>;
interface CallMcpToolOptions extends McpToolOptions {
    toolName: string;
    arguments: Record<string, unknown>;
    authorizeTool?: (tool: McpToolSummary | undefined) => void | Promise<void>;
    transformToolResult?: (result: McpClientToolResult) => McpClientToolResult;
}
export declare function callMcpTool(input: CallMcpToolOptions): Promise<unknown>;
/** Read every tool page without projecting metadata or replacing the caller's transport/error policy. */
export declare function listMcpClientTools(client: Client, input: McpToolListOptions): Promise<Tool[]>;
export {};
