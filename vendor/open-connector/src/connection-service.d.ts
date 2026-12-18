import type { CatalogStore } from "./catalog-store.ts";
import type { IConnectionStore, StoredConnection } from "./connection-store.ts";
import type { ProviderHttpDispatchOptions } from "./core/provider-http-dispatch.ts";
import type { AuthType, CredentialProfile, ResolvedCredential, RuntimeLogger } from "./core/types.ts";
import type { IOAuthCredentialRefresher, OAuthRevocationOutcome } from "./oauth/oauth-credential-refresh-service.ts";
import type { IProviderLoader } from "./providers/provider-loader.ts";
/** Internal storage key for the only connection a provider can have. */
export declare const defaultConnectionName = "default";
/**
 * Connection summary returned to the local console and agent guide.
 */
export interface ConnectionSummary {
    id: string;
    service: string;
    authType: AuthType;
    configured: boolean;
    /** Known credential state; token expiry alone does not require new consent when refresh is available. */
    status?: "active" | "reauth_required";
    virtual: boolean;
    profile: CredentialProfile;
    /** Completed OAuth consent state; absent for legacy and non-OAuth connections. */
    oauthAuthorizationId?: string;
    notion?: {
        duplicatedTemplateId: string;
    };
}
/** Request body for local credential connections. */
export interface ConnectWithCredentialInput {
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
export interface DisconnectedConnectionSummary {
    service: string;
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
    /** List every provider's single default connection (or virtual no-auth entry). */
    listConnections(services?: ReadonlySet<string>): Promise<ConnectionSummary[]>;
    private summarizeProviderConnection;
    listAuthenticatedServices(services: string[]): Promise<string[]>;
    getConnectionSummary(service: string): Promise<ConnectionSummary | undefined>;
    resolveConnection(service: string): Promise<ResolvedConnection>;
    getCredential(service: string): Promise<ResolvedCredential | undefined>;
    /** Return a per-request credential scope for the single default connection. */
    forConnection(): Pick<ConnectionService, "getCredential">;
    connectWithoutAuth(service: string): Promise<ConnectionSummary>;
    connectWithApiKey(service: string, input: ConnectWithCredentialInput): Promise<ConnectionSummary>;
    connectWithCustomCredential(service: string, input: ConnectWithCredentialInput): Promise<ConnectionSummary>;
    setOAuthCredential(service: string, credential: OAuthCredential, signal?: AbortSignal, retirementGeneration?: string): Promise<ConnectionSummary>;
    /** Capture the durable disconnect fence before sending the user to the provider. */
    getRetirementGeneration(service: string): Promise<string>;
    prepareOAuthCredential(service: string, credential: OAuthCredential, signal?: AbortSignal): Promise<OAuthCredential>;
    private selectStoredConnection;
    getStoredConnection(id: string): Promise<StoredConnection>;
    private saveCredential;
    /** Notify integrations only after a local connection has been durably saved. */
    connectionSaved(connectionId: string): Promise<void>;
    disconnect(service: string, options?: DisconnectOptions): Promise<(ConnectionSummary & {
        revoked: OAuthRevocationOutcome;
    }) | DisconnectedConnectionSummary>;
    /** End a grant that was issued but never stored, such as one whose connection could not be saved. */
    revokeUnstoredCredential(service: string, credential: OAuthCredential): Promise<void>;
    private revokeDeletedCredential;
    private createConfiguredConnectionSummary;
    private createStoredConnectionSummary;
    private createNoAuthConnectionSummary;
    /** Rejects provider setup when none of its catalog actions can execute in this runtime. */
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
export {};
