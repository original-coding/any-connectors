import type { CatalogStore } from "../catalog-store.ts";
import type { ConnectionService } from "../connection-service.ts";
import type { ActionSearchIndexProvider } from "../core/action-search.ts";
import type { ProviderHttpDispatchOptions } from "../core/provider-http-dispatch.ts";
import type { ProviderNetworkPolicy } from "../core/provider-network-policy.ts";
import type { RuntimeLogger, TransitFileUpload } from "../core/types.ts";
import type { CustomMcpService } from "../custom-mcp/service.ts";
import type { MarketplaceService } from "../marketplace/marketplace-service.ts";
import type { OAuthClientConfigService } from "../oauth/oauth-client-config-service.ts";
import type { OAuthFlowService } from "../oauth/oauth-flow-service.ts";
import type { IProviderLoader } from "../providers/provider-loader.ts";
import type { SaasExecutionService } from "../saas/saas-execution-service.ts";
import type { SaasOAuthService } from "../saas/saas-oauth-service.ts";
import type { SaasProjectService } from "../saas/saas-project-service.ts";
import type { TriggerMaintenance } from "../triggers/maintenance.ts";
import type { TriggerRunner } from "../triggers/trigger-runner.ts";
import type { LocalAuthOptions } from "./api/auth.ts";
import type { ITransitFileService } from "./files/transit-file-store.ts";
import type { McpOutputMode } from "./mcp-settings.ts";
import type { OAuthServerSettings } from "./oauth/settings.ts";
import type { IIdempotencyStore } from "./storage/idempotency-store.ts";
import type { IOAuthClientStore, IOAuthCodeStore, IOAuthTokenStore, IOAuthSigningKeyStore } from "./storage/oauth-as-stores.ts";
import type { IRuntimePolicyStore } from "./storage/runtime-policy-store.ts";
import type { RuntimeTokenService, IRuntimeTokenStore } from "./storage/runtime-token-service.ts";
import { Hono } from "hono";
import { ActionPolicyService } from "../core/action-policy.ts";
import { ActionRunner } from "./actions/action-runner.ts";
/**
 * Import and evaluate the modules the /mcp and /docs routes defer to their first request. The Node server never
 * calls this, so its startup graph stays small; Cloudflare Workers call it at app creation so an isolate keeps
 * paying module evaluation up front rather than on its first MCP or docs request.
 */
export declare function preloadOptionalServerModules(): Promise<void>;
/**
 * Dependencies required to construct the local connector server.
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
    runtimeTokens: RuntimeTokenService;
    actions: ActionRunner;
    triggers?: TriggerRunner;
    triggerMaintenance?: TriggerMaintenance;
    idempotency: IIdempotencyStore;
    transitFiles: ITransitFileService;
    uploadTransitFile?: (request: Request) => Promise<TransitFileUpload>;
    auth?: LocalAuthOptions;
    /** Inbound OAuth 2.1 authorization server settings; absent/`enabled: false` mounts nothing. */
    oauth?: OAuthServerSettings;
    /**
     * Trust reverse-proxy forwarding headers (`x-forwarded-for`, `x-real-ip`,
     * `cf-connecting-ip`) when keying the OAuth endpoints' rate-limit buckets.
     * Default `false`: keys come from the socket peer address only. Enable only
     * behind a proxy that overwrites these headers.
     */
    trustProxyHeaders?: boolean;
    oauthClients: IOAuthClientStore;
    oauthCodes: IOAuthCodeStore;
    oauthTokens: IOAuthTokenStore;
    oauthKeys: IOAuthSigningKeyStore;
    runtimeTokenStore: IRuntimeTokenStore;
    /** Dedicated token for inbound provider event verification. */
    eventVerifyToken?: string;
    actionPolicy?: ActionPolicyService;
    runtimePolicyStore: IRuntimePolicyStore;
    actionSearch?: ActionSearchIndexProvider;
    registerStaticRoutes?: (app: Hono) => void;
    logger?: RuntimeLogger;
    compressApiResponses?: boolean;
    serveDocumentation?: boolean;
    mcpOutputMode?: McpOutputMode;
    /** Seconds the OAuth completion page waits before closing its window. `0` closes it as soon as it loads. */
    oauthCloseDelaySeconds?: number;
    /** Origins a provider-refusal page may post its result to (`OOMOL_CONNECT_OAUTH_RESULT_ORIGINS`). */
    oauthResultOrigins?: readonly string[];
    marketplace?: MarketplaceService;
    saasProject?: SaasProjectService;
    saas?: SaasExecutionService;
    saasOAuth?: SaasOAuthService;
}
/**
 * Local single-user HTTP server for catalog browsing, credential management,
 * action execution, OpenAPI docs, and MCP tool metadata.
 */
export declare class ConnectServer {
    private readonly options;
    private readonly actionSearch;
    private readonly actionPolicy;
    private readonly proxyRunner;
    private readonly getPolicySnapshot;
    constructor(options: IConnectServerOptions);
    createApp(): Hono;
}
export {};
