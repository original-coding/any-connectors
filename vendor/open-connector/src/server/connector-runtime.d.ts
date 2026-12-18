import type { ActionPolicyConfig } from "../core/action-policy.ts";
import type { ProviderHttpDispatchOptions } from "../core/provider-http-dispatch.ts";
import type { ProviderNetworkPolicy } from "../core/provider-network-policy.ts";
import type { RuntimeLogger } from "../core/types.ts";
import type { McpOAuthClientMetadata } from "../custom-mcp/definition.ts";
import type { CustomProvider } from "../provider.ts";
import type { RuntimeJwtConfig } from "./api/runtime-jwt.ts";
import type { S3TransitClientOptions } from "./files/s3-transit-files.ts";
import type { McpOutputMode } from "./mcp-settings.ts";
import type { OAuthServerSettings } from "./oauth/settings.ts";
/** Where the runtime reads its catalog and migrations from. The package default is its bundled assets directory. */
export interface ConnectorAssets {
    /** Directory of generated provider catalog JSON files. */
    catalogDir: string;
    /** Schema-free startup index of `catalogDir`, or undefined when the generator did not write one. */
    catalogIndexFile?: string;
    /** Directory of SQL migrations: `*.sql` for SQLite and `postgresql/*.sql` for PostgreSQL. */
    migrationDirectory: string;
}
/** Use PostgreSQL instead of the SQLite database under `dataDir`. */
export interface ConnectorPostgresOptions {
    connectionString: string;
    /** Connection pool size. */
    poolMax?: number;
    /** Time allowed to establish one connection. */
    connectionTimeoutMs?: number;
}
export interface ConnectorS3Options extends S3TransitClientOptions {
    bucket: string;
}
/** Retention and size limit of the files exchanged with providers. */
export interface ConnectorTransitFileOptions {
    /** Lifetime of a transit file before cleanup. Defaults to one day. */
    ttlSeconds?: number;
    /** Maximum upload size. Defaults to 100 MiB. */
    maxBytes?: number;
    /** Omit to store transit files under dataDir/files. */
    s3?: ConnectorS3Options;
}
/** Explicit configuration for one Node.js or Bun runtime. Environment variables are owned by the host. */
export interface ConnectorRuntimeOptions {
    /** Writable directory for the SQLite database, local transit files and upload staging. */
    dataDir: string;
    /** External HTTP(S) URL, optionally including a mount path such as /connector. */
    publicOrigin: string;
    /** False when the host supplied a development fallback instead of an explicit public origin. */
    publicOriginConfigured?: boolean;
    /** Encrypts stored credentials, OAuth client configuration, pending OAuth state and replayed action responses. Omit to store them in plain text. */
    encryptionKey?: string;
    /** Bearer token required for management requests such as connections, OAuth clients and policies. Omit to leave them open. */
    adminToken?: string;
    /** Static bearer token for the /v1 and /mcp execution API. JWT verification and console-issued tokens are the alternatives. */
    runtimeToken?: string;
    /** Which credentials `/mcp` + `/v1` accept; default `runtime_token` (historical behavior). */
    authMode?: "none" | "runtime_token" | "oauth" | "mixed";
    /** Inbound OAuth 2.1 authorization server for remote MCP clients (ChatGPT et al). */
    oauth?: OAuthServerSettings;
    /**
     * Trust reverse-proxy forwarding headers when keying the OAuth endpoints'
     * rate-limit buckets. Default `false`; see `OAuthRoutesOptions`.
     */
    trustProxyHeaders?: boolean;
    /** Dedicated bearer token for inbound provider event verification. Kept separate from the admin token. */
    eventVerifyToken?: string;
    /** Verify /v1 bearer tokens as JWTs against a JWKS endpoint. */
    jwt?: RuntimeJwtConfig;
    postgres?: ConnectorPostgresOptions;
    network?: ProviderNetworkPolicy;
    /** Opt-in admission and result feedback for every provider HTTP transport attempt. */
    providerHttpDispatch?: ProviderHttpDispatchOptions;
    /** Allow or block actions, proxies and Triggers by name. */
    actionPolicy?: ActionPolicyConfig;
    /** Services, or `*`, whose connections may carry their own OAuth client instead of the configured one. */
    allowedCustomOAuth?: string[];
    transitFiles?: ConnectorTransitFileOptions;
    /** Maximum number of recent action run records to retain. */
    runLimit?: number;
    /** Read action JSON schemas from the catalog files on demand instead of holding them in memory. Defaults to true. */
    lazySchemas?: boolean;
    /** Provider files whose action schemas stay cached while `lazySchemas` is on. */
    schemaCacheFiles?: number;
    /** Custom providers registered at startup next to the bundled ones. An invalid definition or a bundled or repeated service id fails startup. */
    customProviders?: readonly CustomProvider[];
    /** Override the bundled catalog and migrations. */
    assets?: ConnectorAssets;
    /** Receives startup and request diagnostics. Omit for silence. */
    logger?: RuntimeLogger;
    /** The standalone host opts into API-reference HTML. Authorization completion pages are always available. */
    apiReference?: boolean;
    /** Defaults to compatible JSON text. Use compact only with clients that consume structuredContent. */
    mcpOutputMode?: McpOutputMode;
    /** Seconds the OAuth completion page waits before closing its window. Defaults to 5; `0` closes it as soon as it loads. */
    oauthCloseDelaySeconds?: number;
    /** Exact origins a provider-refusal callback page may post its result to. Never `*`. */
    oauthResultOrigins?: string[];
    /** Name and links Connect sends when it registers its own OAuth client with a custom MCP server. */
    customMcpOAuthClient?: McpOAuthClientMetadata;
}
/** Standard web requests are the host boundary; credentials, databases and framework objects stay private. */
export interface ConnectorRuntime {
    readonly runtimeAuthConfigured: boolean;
    /** Cancellation follows SSE bodies until they end. */
    fetch(request: Request): Promise<Response>;
    /** Abort active requests, wait for their handlers, and close owned resources. Safe to call repeatedly. */
    close(): Promise<void>;
}
export { getConnectorAssetDirectory } from "./connector-assets.ts";
/** Create a headless runtime without opening a listener or installing process signal handlers. */
export declare function createConnectorRuntime(options: ConnectorRuntimeOptions): Promise<ConnectorRuntime>;
export type { RuntimeProviderSetup } from "./api/runtime-api.ts";
