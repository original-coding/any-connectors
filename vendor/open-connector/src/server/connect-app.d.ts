import type { CatalogStore } from "../catalog-store.ts";
import type { ActionPolicyService } from "../core/action-policy.ts";
import type { ProviderHttpDispatchOptions } from "../core/provider-http-dispatch.ts";
import type { ProviderNetworkPolicy } from "../core/provider-network-policy.ts";
import type { RuntimeLogger, TransitFileUpload } from "../core/types.ts";
import type { McpOAuthClientMetadata } from "../custom-mcp/definition.ts";
import type { IProviderLoader } from "../providers/provider-loader.ts";
import type { RuntimeJwtVerifier } from "./api/runtime-jwt.ts";
import type { ITransitFileService } from "./files/transit-file-store.ts";
import type { McpOutputMode } from "./mcp-settings.ts";
import type { OAuthServerSettings } from "./oauth/settings.ts";
import type { ISecretCodec } from "./secrets/secret-codec-core.ts";
import type { RuntimeDatabase } from "./storage/runtime-database.ts";
import type { Hono } from "hono";
import { SaasCleanupService } from "../saas/saas-cleanup-service.ts";
import { TriggerMaintenance } from "../triggers/maintenance.ts";
interface ConnectAppOptions {
    network?: ProviderNetworkPolicy;
    catalog: CatalogStore;
    /** Services registered through `customProviders`; a stored custom MCP provider must not reuse one. */
    customProviderServices?: readonly string[];
    providerLoader: IProviderLoader;
    providerHttpDispatch?: ProviderHttpDispatchOptions;
    runtimeDatabase: RuntimeDatabase;
    transitFiles: ITransitFileService;
    uploadTransitFile?: (request: Request) => Promise<TransitFileUpload>;
    publicOrigin: string;
    configuredOrigin?: string;
    secretCodec: ISecretCodec;
    adminToken?: string;
    runtimeToken?: string;
    eventVerifyToken?: string;
    requireRuntimeAuth?: boolean;
    /** Which credentials `/mcp` + `/v1` accept; default `runtime_token` (historical behavior). */
    authMode?: "none" | "runtime_token" | "oauth" | "mixed";
    /** Inbound OAuth 2.1 authorization server settings; `enabled: false` (default) mounts nothing. */
    oauth?: OAuthServerSettings;
    /**
     * Trust reverse-proxy forwarding headers when keying the OAuth endpoints'
     * rate-limit buckets. Default `false`; see `OAuthRoutesOptions`.
     */
    trustProxyHeaders?: boolean;
    allowedCustomOAuth?: string[];
    /**
     * Variables to read `OAUTH_<SERVICE>_*` application OAuth clients from, such as the
     * Worker env. Only services of `catalog` qualify, so a stored custom MCP server keeps its own client.
     */
    oauthClientEnvironment?: object;
    verifyRuntimeJwt?: RuntimeJwtVerifier;
    actionPolicy?: ActionPolicyService;
    registerStaticRoutes?: (app: Hono) => void;
    logger?: RuntimeLogger;
    computeRuntimeAuthConfigured?: boolean;
    compressApiResponses?: boolean;
    serveDocumentation?: boolean;
    mcpOutputMode?: McpOutputMode;
    oauthCloseDelaySeconds?: number;
    oauthResultOrigins?: string[];
    /** Name and links Connect sends when it registers its own OAuth client with a custom MCP server. */
    customMcpOAuthClient?: McpOAuthClientMetadata;
}
export interface ConnectApp {
    saasCleanup: SaasCleanupService;
    triggerMaintenance: TriggerMaintenance;
    app: Hono;
    runtimeAuthConfigured: boolean;
}
export declare function createConnectApp(options: ConnectAppOptions): Promise<ConnectApp>;
export {};
