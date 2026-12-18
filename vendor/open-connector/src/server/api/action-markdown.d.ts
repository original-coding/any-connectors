import type { ConnectionSummary } from "../../connection-service.ts";
import type { ActionPolicyDecision } from "../../core/action-policy.ts";
import type { ActionDefinition } from "../../core/types.ts";
/** HTTP callers get request examples against the runtime's public origin. */
interface HttpActionGuideTransport {
    kind: "http";
    /** Public origin of the runtime, for example `https://connector.example.com`. */
    origin: string;
}
/** MCP callers get an `execute_action` tool example instead of HTTP requests. */
interface McpActionGuideTransport {
    kind: "mcp";
}
type ActionGuideTransport = HttpActionGuideTransport | McpActionGuideTransport;
export interface ActionMarkdownContext {
    /** How the caller executes actions; selects the examples and agent notes the guide renders. */
    transport: ActionGuideTransport;
    connection?: ConnectionSummary;
    policy?: ActionPolicyDecision;
}
/**
 * Render a compact action guide for coding agents and humans who want the raw
 * execution contract without browsing the full catalog JSON.
 */
export declare function renderActionMarkdown(action: ActionDefinition, context: ActionMarkdownContext): string;
export {};
