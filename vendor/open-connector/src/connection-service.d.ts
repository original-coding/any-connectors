import type { CatalogStore } from "./catalog-store.ts";
import type { IConnectionStore, StoredConnection } from "./connection-store.ts";
import type { ProviderHttpDispatchOptions } from "./core/provider-http-dispatch.ts";
import type { AuthType, CredentialProfile, ResolvedCredential, RuntimeLogger } from "./core/types.ts";
import type { IOAuthCredentialRefresher, OAuthRevocationOutcome } from "./oauth/oauth-credential-refresh-service.ts";
import type { IProviderLoader } from "./providers/provider-loader.ts";
/** Connection summary returned to the local console and agent guide. */
export interface ConnectionSummary {
    id: string;
    service: string;
    connectionName: string;
    /** Whether this connection is selectable by MCP/HTTP; disabled connections remain in the console. */
    enabled: boolean;
    default: boolean;
    authType: AuthType;
    configured: boolean;
    /** Known credential state; token expiry alone does not require new consent when refresh is available. */
    status?: "active" | "reauth_required";
    virtual: boolean;
    profile: CredentialProfile;
    /** Completed OAuth consent state; absent for legacy and non-OAuth connections. */
    oauthAuthorizationId?: string;
    /** Non-secret credential field values for console prefill; omitted from agent-facing payloads. */
    publicValues?: Record<string, string>;
    /** Last periodic credential check time for a stored credential. */
    healthCheckedAt?: string;
    /** Last periodic credential check failure code; absent after a successful check. */
    healthErrorCode?: string;
    notion?: {
        duplicatedTemplateId: string;
    };
}
/** Request body for local credential connections. */
export interface ConnectWithCredentialInput {
    connectionName?: string;
    values?: Record<string, unknown>;
    signal?: AbortSignal;
}
interface ConnectionServiceOptions {
    providerHttpDispatch?: ProviderHttpDispatchOptions;
    catalog: CatalogStore;
    oauthCredentials?: IOAuthCredentialRefresher;
    providerLoader: IProviderLoader;
    store: IConnectionStore;
    logger?: RuntimeLogger;
    /** Runs after local credentials have been saved. */
    onConnected?: (summary: ConnectionSummary, credential: ResolvedCredential) => Promise<void>;
}
interface DisconnectOptions {
    /** `true` also requests OAuth token revocation at the provider once the credential is deleted here. */
    revoke?: boolean;
}
export interface CredentialCheckResult {
    checked: boolean;
    ok: boolean;
    errorCode?: string;
    connection?: ConnectionSummary;
}
export interface DisconnectedConnectionSummary {
    service: string;
    connectionName: string;
    configured: false;
    /** What the disconnect did about the grant at the provider; see {@link OAuthRevocationOutcome}. */
    revoked: OAuthRevocationOutcome;
}
export type ResolvedConnection = LocalResolvedConnection;
interface LocalResolvedConnection {
    source: "local";
    summary?: ConnectionSummary;
    credential?: ResolvedCredential;
}
type OAuthCredential = Extract<ResolvedCredential, {
    authType: "oauth2";
}>;
/**
 * Coordinates local provider connection state for one default connection per provider.
 *
 * No-auth providers are treated as virtual connections so open-source users can
 * run public actions without configuration.
 */
export declare class ConnectionService {
    private readonly providerHttpDispatch?;
    private readonly catalog;
    private readonly credentials;
    private readonly oauthCredentials?;
    private readonly providerLoader;
    private readonly store;
    private readonly logger?;
    private readonly onConnected?;
    constructor(input: ConnectionServiceOptions);
    listConnections(services?: ReadonlySet<string>): Promise<ConnectionSummary[]>;
    listConnectionsByService(service: string): Promise<ConnectionSummary[]>;
    private summarizeProviderConnections;
    listAuthenticatedServices(services: string[]): Promise<string[]>;
    getConnectionSummary(service: string, connectionName?: string): Promise<ConnectionSummary | undefined>;
    resolveConnection(service: string, connectionName?: string): Promise<ResolvedConnection>;
    getCredential(service: string, connectionName?: string): Promise<ResolvedCredential | undefined>;
    forConnection(connectionName?: string): Pick<ConnectionService, "getCredential">;
    private assertNamedConnection;
    connectWithoutAuth(service: string, input?: { connectionName?: string }): Promise<ConnectionSummary>;
    connectWithApiKey(service: string, input: ConnectWithCredentialInput): Promise<ConnectionSummary>;
    connectWithCustomCredential(service: string, input: ConnectWithCredentialInput): Promise<ConnectionSummary>;
    setOAuthCredential(service: string, credential: OAuthCredential, connectionName?: string, signal?: AbortSignal, retirementGeneration?: string): Promise<ConnectionSummary>;
    getRetirementGeneration(service: string, connectionName?: string): Promise<string>;
    prepareOAuthCredential(service: string, credential: OAuthCredential, signal?: AbortSignal): Promise<OAuthCredential>;
    private selectStoredConnection;
    getStoredConnection(id: string): Promise<StoredConnection>;
    checkStoredConnection(service: string, connectionName?: string, signal?: AbortSignal): Promise<CredentialCheckResult>;
    markHealth(service: string, connectionName?: string, errorCode?: string | null): Promise<boolean>;
    resolveConnectionName(service: string, connectionName?: string): Promise<string>;
    setConnectionEnabled(service: string, connectionName: string | undefined, enabled: boolean): Promise<ConnectionSummary>;
    setDefaultConnection(service: string, connectionName?: string): Promise<ConnectionSummary>;
    renameConnection(service: string, connectionName: string | undefined, newConnectionName: string): Promise<ConnectionSummary>;
    private saveCredential;
    connectionSaved(connectionId: string): Promise<void>;
    disconnect(service: string, connectionName?: string, options?: DisconnectOptions): Promise<(ConnectionSummary & {
        revoked: OAuthRevocationOutcome;
    }) | DisconnectedConnectionSummary>;
    revokeUnstoredCredential(service: string, credential: OAuthCredential): Promise<void>;
    private revokeDeletedCredential;
    private createConfiguredConnectionSummary;
    private createStoredConnectionSummary;
    private createNoAuthConnectionSummary;
    assertProviderAvailable(service: string): void;
    private getProvider;
    private getAvailableProvider;
    private supportsAuth;
    private getApiKeyDefinition;
    private getCustomCredentialDefinition;
    private validateApiKeyCredential;
    private validateCustomCredential;
    private validateOAuthCredential;
    private createValidatorOptions;
    private runCredentialValidator;
    private assertNotCancelled;
    private buildCredentialRuntimeData;
    private mergeCredentialRuntimeData;
    private createCredentialProfile;
    private createNoAuthProfile;
    private createDefaultAccountId;
    private createDefaultDisplayName;
}
export declare function normalizeConnectionName(value?: string): string;
export declare const defaultConnectionName: string;
