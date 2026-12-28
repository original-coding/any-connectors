import type { ActionDefinition, OAuth2AuthDefinition, ProviderDefinition } from "../core/types.ts";
import type { McpHttpTransport } from "../providers/mcp-client.ts";
export interface McpHeaderDefinition {
    name: string;
    prefix: string;
}
export type CustomMcpAuth = {
    type: "none";
} | {
    type: "headers";
    headers: McpHeaderDefinition[];
} | {
    type: "oauth2";
    definition: OAuth2AuthDefinition;
};
export interface CustomMcpRegistration {
    service?: string;
    displayName: string;
    endpoint: string;
    transport: McpHttpTransport;
    /** Explicit per-service permission to target loopback addresses; OAuth2 services must keep this false. */
    allowLoopback?: boolean;
    auth: {
        type: "none";
    } | {
        type: "headers";
        headers: McpHeaderDefinition[];
    } | {
        type: "oauth2";
        client?: {
            clientId: string;
            clientSecret?: string;
        };
        manual?: Pick<OAuth2AuthDefinition, "authorizationUrl" | "tokenUrl" | "scopes" | "tokenEndpointAuthMethod"> & {
            issuer: string;
        };
    };
}
/** Administrator-owned endpoint and authentication layout; credentials belong to connections. */
export interface CustomMcpConfig {
    service: string;
    displayName: string;
    endpoint: string;
    transport: McpHttpTransport;
    allowLoopback: boolean;
    auth: CustomMcpAuth;
    enabled: boolean;
}
export interface CustomMcpRecord extends CustomMcpConfig {
    revision: string;
    actions: ActionDefinition[];
    syncedAt?: string;
    syncError?: string;
}
export declare function customMcpProvider(record: CustomMcpRecord): ProviderDefinition;
/** Client metadata Connect sends when it registers itself with an MCP authorization server. */
export interface McpOAuthClientMetadata {
    clientName: string;
    logoUri?: string;
    clientUri?: string;
}
/** Deployment settings for {@link McpOAuthClientMetadata}; blank values fall back to the defaults. */
export interface McpOAuthClientSettings {
    clientName?: string;
    logoUri?: string;
    clientUri?: string;
}
export declare const DEFAULT_MCP_OAUTH_CLIENT_NAME: string;
/** Read the client name and the optional public HTTPS links shown on authorization consent screens. */
export declare function readMcpOAuthClientMetadata(settings: McpOAuthClientSettings): McpOAuthClientMetadata;
/** Display names share one namespace with built-in providers. */
export declare function customMcpNameKey(name: string): string;
/** Suggest a readable service identifier from the display name. */
export declare function suggestMcpService(name: string): string;
