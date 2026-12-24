import type { CatalogStore } from "../catalog-store.ts";
import type { ConnectionService } from "../connection-service.ts";
import type { ActionSearchIndexProvider } from "../core/action-search.ts";
import type { ProviderHttpDispatchOptions } from "../core/provider-http-dispatch.ts";
import type { ProviderNetworkPolicy } from "../core/provider-network-policy.ts";
import type { RuntimeLogger } from "../core/types.ts";
import type { CustomMcpService } from "../custom-mcp/service.ts";
import type { OAuthClientConfigService } from "../oauth/oauth-client-config-service.ts";
import type { OAuthFlowService } from "../oauth/oauth-flow-service.ts";
import type { IProviderLoader } from "../providers/provider-loader.ts";
import type { LocalAuthOptions } from "./api/auth.ts";
import type { McpOutputMode } from "./mcp-settings.ts";
import { Hono } from "hono";
import { ActionPolicyService } from "../core/action-policy.ts";
import { ActionRunner } from "./actions/action-runner.ts";
/**
 * Dependencies required to construct the minimal local connector server.
 */
interface IConnectServerOptions {
    customMcp?: CustomMcpService;
    network?: ProviderNetworkPolicy;
    providerHttpDispatch?: ProviderHttpDispatchOptions;
    catalog: CatalogStore;
    /** Public origin of this runtime, used for the HTTP request examples in Action guides. */
    publicOrigin: string;
    providerLoader: IProviderLoader;
    connections: ConnectionService;
    oauthClientConfigs: OAuthClientConfigService;
    oauthFlow: OAuthFlowService;
    actions: ActionRunner;
    auth?: LocalAuthOptions;
    actionPolicy?: ActionPolicyService;
    actionSearch?: ActionSearchIndexProvider;
    registerStaticRoutes?: (app: Hono) => void;
    logger?: RuntimeLogger;
    compressApiResponses?: boolean;
    mcpOutputMode?: McpOutputMode;
    mcpServerVersion?: string;
    /** Seconds the OAuth completion page waits before closing its window. `0` closes it as soon as it loads. */
    oauthCloseDelaySeconds?: number;
    /** Origins a provider-refusal page may post its result to (`OOMOL_CONNECT_OAUTH_RESULT_ORIGINS`). */
    oauthResultOrigins?: readonly string[];
}
/**
 * Local single-user HTTP server for catalog browsing, credential management,
 * action execution, OpenAPI docs, and MCP tool metadata.
 */
export declare class ConnectServer {
    private readonly options;
    private readonly actionSearch;
    private readonly actionPolicy;
    private readonly getPolicySnapshot;
    constructor(options: IConnectServerOptions);
    createApp(): Hono;
}
export {};
