import type { CatalogStore } from "../catalog-store.ts";
import type { ActionPolicyService } from "../core/action-policy.ts";
import type { ProviderHttpDispatchOptions } from "../core/provider-http-dispatch.ts";
import type { ProviderNetworkPolicy } from "../core/provider-network-policy.ts";
import type { RuntimeLogger } from "../core/types.ts";
import type { McpOAuthClientMetadata } from "../custom-mcp/definition.ts";
import type { IProviderLoader } from "../providers/provider-loader.ts";
import type { McpOutputMode } from "./mcp-settings.ts";
import type { ISecretCodec } from "./secrets/secret-codec-core.ts";
import type { RuntimeDatabase } from "./storage/runtime-database.ts";
import type { Hono } from "hono";
interface ConnectAppOptions {
    network?: ProviderNetworkPolicy;
    catalog: CatalogStore;
    /** Services registered through `customProviders`; a stored custom MCP provider must not reuse one. */
    customProviderServices?: readonly string[];
    providerLoader: IProviderLoader;
    providerHttpDispatch?: ProviderHttpDispatchOptions;
    /** Only the connection, connection-request, OAuth client/state and custom MCP stores are read. */
    runtimeDatabase: Pick<RuntimeDatabase, "customMcpStore" | "connectionRequestStore" | "connectionStore" | "oauthClientConfigStore" | "oauthStateStore">;
    publicOrigin: string;
    secretCodec: ISecretCodec;
    adminToken?: string;
    runtimeToken?: string;
    allowedCustomOAuth?: string[];
    /**
     * Variables to read `OAUTH_<SERVICE>_*` application OAuth clients from, such as the
     * Worker env. Only services of `catalog` qualify, so a stored custom MCP server keeps its own client.
     */
    oauthClientEnvironment?: object;
    actionPolicy?: ActionPolicyService;
    registerStaticRoutes?: (app: Hono) => void;
    logger?: RuntimeLogger;
    compressApiResponses?: boolean;
    mcpOutputMode?: McpOutputMode;
    oauthCloseDelaySeconds?: number;
    oauthResultOrigins?: string[];
    /** Name and links Connect sends when it registers its own OAuth client with a custom MCP server. */
    customMcpOAuthClient?: McpOAuthClientMetadata;
}
export interface ConnectApp {
    app: Hono;
    runtimeAuthConfigured: boolean;
}
export declare function createConnectApp(options: ConnectAppOptions): Promise<ConnectApp>;
export {};
