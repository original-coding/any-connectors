import type { ActionPolicyConfig } from "../core/action-policy.ts";
import type { ProviderHttpDispatchOptions } from "../core/provider-http-dispatch.ts";
import type { ProviderNetworkPolicy } from "../core/provider-network-policy.ts";
import type { RuntimeLogger } from "../core/types.ts";
import type { McpOAuthClientMetadata } from "../custom-mcp/definition.ts";
import type { CustomProvider } from "../provider.ts";
import type { Hono } from "hono";
import type { McpOutputMode } from "./mcp-settings.ts";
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
/** Explicit configuration for one Node.js or Bun runtime. Environment variables are owned by the host. */
export interface ConnectorRuntimeOptions {
    /** Writable directory for the SQLite database and its runtime data. */
    dataDir: string;
    /** External HTTP(S) URL, optionally including a mount path such as /connector. */
    publicOrigin: string;
    /** Encrypts stored credentials, OAuth client configuration and pending OAuth state. Omit to store them in plain text. */
    encryptionKey?: string;
    /** Local bearer token accepted by the console API and agent endpoints; the host passes the same value as `runtimeToken`. */
    adminToken?: string;
    /** Local bearer token accepted by the console API and agent endpoints. */
    runtimeToken?: string;
    postgres?: ConnectorPostgresOptions;
    network?: ProviderNetworkPolicy;
    /** Opt-in admission and result feedback for every provider HTTP transport attempt. */
    providerHttpDispatch?: ProviderHttpDispatchOptions;
    /** Deployment action policy used for internal execution checks; defaults to allow all. */
    actionPolicy?: ActionPolicyConfig;
    /** Services, or `*`, whose connections may carry their own OAuth client instead of the configured one. */
    allowedCustomOAuth?: string[];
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
    /** Defaults to compatible JSON text. Use compact only with clients that consume structuredContent. */
    mcpOutputMode?: McpOutputMode;
    /** Seconds the OAuth completion page waits before closing its window. Defaults to 5; `0` closes it as soon as it loads. */
    oauthCloseDelaySeconds?: number;
    /** Exact origins a provider-refusal callback page may post its result to. Never `*`. */
    oauthResultOrigins?: string[];
    /** Name and links Connect sends when it registers its own OAuth client with a custom MCP server. */
    customMcpOAuthClient?: McpOAuthClientMetadata;
    /** Variables to read `OAUTH_<SERVICE>_*` application OAuth clients from. */
    oauthClientEnvironment?: object;
    /** Optional console static fallback layered over runtime 404s. */
    registerStaticRoutes?: (app: Hono) => void;
    /** Compress dashboard JSON responses. Defaults to true. */
    compressApiResponses?: boolean;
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
