import type { ConnectionSummary } from "../connection-service.ts";
import type { ResolvedCredential, RuntimeLogger } from "../core/types.ts";
import type { OAuthClientConfigService } from "../oauth/oauth-client-config-service.ts";
import type { CustomMcpStore } from "../server/storage/custom-mcp-store.ts";
import type { CustomMcpCatalog } from "./catalog.ts";
import type { CustomMcpRecord, CustomMcpRegistration, McpOAuthClientMetadata } from "./definition.ts";
interface CustomMcpServiceOptions {
    catalog: CustomMcpCatalog;
    store: CustomMcpStore;
    oauthClientConfigs: OAuthClientConfigService;
    /** Name and links shown on the consent screen when Connect registers its own OAuth client. */
    oauthClientMetadata?: McpOAuthClientMetadata;
    logger?: RuntimeLogger;
    markConnectionHealth?: (service: string, connectionName: string, errorCode: string | null) => Promise<boolean>;
}
/** Owns registration and publication of complete MCP tool snapshots. */
export declare class CustomMcpService {
    readonly catalog: CustomMcpCatalog;
    private readonly store;
    private readonly oauthClientConfigs;
    private readonly oauthClientMetadata;
    private readonly logger?;
    private readonly markConnectionHealth?;
    private readonly syncs;
    constructor(options: CustomMcpServiceOptions);
    get(service: string): CustomMcpRecord;
    create(input: CustomMcpRegistration, redirectUri: string, signal?: AbortSignal): Promise<CustomMcpRecord>;
    private assertServiceAvailable;
    update(service: string, displayName: string, enabled: boolean, allowLoopback?: boolean): Promise<CustomMcpRecord>;
    private assertNameAvailable;
    delete(service: string): Promise<void>;
    /**
     * Remove a stored record that a provider of the base catalog hides because it uses the same service id. That
     * provider now owns the service's connections and OAuth client, so only the record is removed. A record missing from
     * the request's snapshot for any other reason, such as one created after it, is unknown to this request.
     */
    private deleteHidden;
    sync(service: string, credential?: ResolvedCredential, signal?: AbortSignal): Promise<CustomMcpRecord>;
    private syncOnce;
    connectionSaved(summary: ConnectionSummary, credential: ResolvedCredential): Promise<void>;
}
export {};
