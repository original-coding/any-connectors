import type { CatalogStore } from "./catalog-store.ts";
import type { IConnectionStore, StoredConnection, StoredSaasConnection, SaasConnectionReference } from "./connection-store.ts";
import type { ConnectionGrantTarget } from "./core/action-policy.ts";
import type { ProviderHttpDispatchOptions } from "./core/provider-http-dispatch.ts";
import type { ScopeFilter } from "./core/scope.ts";
import type { AuthType, CredentialProfile, ResolvedCredential, RuntimeLogger } from "./core/types.ts";
import type { MarketplacePricing, MarketplaceService } from "./marketplace/marketplace-service.ts";
import type { IOAuthCredentialRefresher, OAuthRevocationOutcome } from "./oauth/oauth-credential-refresh-service.ts";
import type { IProviderLoader } from "./providers/provider-loader.ts";
export declare const defaultConnectionName = "default";
/**
 * Connection summary returned to the local console.
 */
export interface ConnectionSummary {
    id: string;
    service: string;
    connectionName: string;
    authType: AuthType | "marketplace";
    configured: boolean;
    /** Known credential state; token expiry alone does not require new consent when refresh is available. */
    status?: "active" | "reauth_required";
    virtual: boolean;
    default: boolean;
    profile: CredentialProfile;
    /** Opaque isolation scope the connection was stored with; absent for an unscoped connection. */
    scope?: string;
    /** Completed OAuth consent state; absent for legacy and non-OAuth connections. */
    oauthAuthorizationId?: string;
    notion?: {
        duplicatedTemplateId: string;
    };
    marketplace?: {
        id: string;
        pricing: MarketplacePricing;
    };
    saas?: StoredSaasConnection["reference"];
}
export interface ManagedConnectionSummary extends ConnectionSummary {
    status: "active" | "reauth_required";
    comment: string | null;
}
/** Request body for local credential connections. */
export interface ConnectWithCredentialInput {
    connectionName?: string;
    values?: Record<string, unknown>;
    signal?: AbortSignal;
    expectedConnection?: StoredConnection;
    comment?: string | null;
    /** Stores the connection in this isolation scope. Reusing a name that belongs to another scope is rejected. */
    scope?: string;
}
export interface ConnectWithoutAuthInput {
    connectionName?: string;
}
interface ConnectionServiceOptions {
    providerHttpDispatch?: ProviderHttpDispatchOptions;
    catalog: CatalogStore;
    oauthCredentials?: IOAuthCredentialRefresher;
    providerLoader: IProviderLoader;
    store: IConnectionStore;
    logger?: RuntimeLogger;
    marketplace?: MarketplaceService;
    /** Runs after local credentials have been saved. */
    onConnected?: (summary: ConnectionSummary, credential: ResolvedCredential) => Promise<void>;
}
interface DisconnectOptions {
    /**
     * `true` also requests OAuth token revocation at the provider once the credential is
     * deleted here, and the answer's `revoked` says how that went. Omitted or
     * `false` (the default) deletes the credential alone and answers `skipped` —
     * the right call when another connection of the same account shares the
     * grant at the provider, where revoking would end the one that stays.
     */
    revoke?: boolean;
    /** Only disconnect a connection of this scope: a row of another scope is never read, revoked or deleted. */
    within?: ScopeFilter;
}
export interface DisconnectedConnectionSummary {
    service: string;
    connectionName: string;
    configured: false;
    /** What the disconnect did about the grant at the provider; see {@link OAuthRevocationOutcome}. */
    revoked: OAuthRevocationOutcome;
}
export type ResolvedConnection = LocalResolvedConnection | MarketplaceResolvedConnection | SaasResolvedConnection;
interface LocalResolvedConnection {
    source: "local";
    summary?: ConnectionSummary;
    credential?: ResolvedCredential;
}
interface MarketplaceResolvedConnection {
    source: "marketplace";
    summary: ConnectionSummary;
}
interface SaasResolvedConnection {
    source: "saas";
    summary: ManagedConnectionSummary;
    reference: SaasConnectionReference;
}
type OAuthCredential = Extract<ResolvedCredential, {
    authType: "oauth2";
}>;
/**
 * Coordinates local provider connection state.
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
    private readonly marketplace?;
    private readonly onConnected?;
    constructor(input: ConnectionServiceOptions);
    /** `within` limits every lookup to one scope; omit it only for operator views. */
    listConnections(services?: ReadonlySet<string>, within?: ScopeFilter): Promise<ConnectionSummary[]>;
    listConnectionsByService(service: string, within?: ScopeFilter): Promise<ConnectionSummary[]>;
    /**
     * List one provider's connections: the stored ones, or the virtual no-auth entry when there are
     * none, with the Marketplace entry appended after whatever already answers for the provider.
     * Only the first entry is the default.
     */
    private summarizeProviderConnections;
    /** Read which providers the operator enabled in the Marketplace, keyed by service id. */
    private loadProviderPreferences;
    listAuthenticatedServices(services: string[], within?: ScopeFilter): Promise<string[]>;
    getConnectionSummary(service: string, connectionName?: string, connectionId?: string, within?: ScopeFilter): Promise<ConnectionSummary | undefined>;
    resolveConnection(service: string, connectionName?: string, connectionId?: string, within?: ScopeFilter): Promise<ResolvedConnection>;
    getCredential(service: string, connectionName?: string): Promise<ResolvedCredential | undefined>;
    /**
     * Return a per-request credential scope for one connection name.
     *
     * The returned object resolves each service at most once and caches the
     * promise, so a provider that asks twice - a credential-derived base URL plus
     * an auth header, for example - costs one store read and one OAuth refresh
     * check. Caching the promise rather than its value replays a rejection
     * identically instead of retrying it.
     */
    forConnection(connectionName?: string): Pick<ConnectionService, "getCredential">;
    connectWithoutAuth(service: string, input?: ConnectWithoutAuthInput): Promise<ConnectionSummary>;
    connectWithApiKey(service: string, input: ConnectWithCredentialInput): Promise<ConnectionSummary>;
    connectWithCustomCredential(service: string, input: ConnectWithCredentialInput): Promise<ConnectionSummary>;
    setOAuthCredential(service: string, credential: Extract<ResolvedCredential, {
        authType: "oauth2";
    }>, connectionNameInput?: string, signal?: AbortSignal, retirementGeneration?: string, scope?: string): Promise<ConnectionSummary>;
    /** The facts a runtime grant is checked against, for callers that only hold a connection id. */
    getConnectionGrantTarget(id: string): Promise<ConnectionGrantTarget>;
    /** The scope a connection was stored with, for operator paths that replace a connection by name. */
    getStoredScope(service: string, connectionName?: string): Promise<string | undefined>;
    /** Capture the durable disconnect fence before sending the user to the provider. */
    getRetirementGeneration(service: string, connectionName?: string): Promise<string>;
    prepareOAuthCredential(service: string, credential: OAuthCredential, signal?: AbortSignal): Promise<OAuthCredential>;
    private selectStoredConnection;
    getStoredConnection(id: string, within?: ScopeFilter): Promise<StoredConnection>;
    /** The stored connections of a scope, including ones whose provider has left the catalog. */
    listStoredConnections(within: ScopeFilter): Promise<StoredConnection[]>;
    listManagedConnections(within?: ScopeFilter): Promise<ManagedConnectionSummary[]>;
    getManagedConnection(id: string, within?: ScopeFilter): Promise<ManagedConnectionSummary>;
    private createManagedConnectionSummary;
    private saveCredential;
    /** Notify integrations only after a local connection has been durably saved. */
    connectionSaved(connectionId: string): Promise<void>;
    private replaceCredential;
    disconnect(service: string, connectionNameInput?: string, options?: DisconnectOptions): Promise<(ConnectionSummary & {
        revoked: OAuthRevocationOutcome;
    }) | DisconnectedConnectionSummary>;
    /** End a grant that was issued but never stored, such as one whose scope was deleted during authorization. */
    revokeUnstoredCredential(service: string, credential: OAuthCredential): Promise<void>;
    /**
     * End the grant at the provider once its credential is deleted here, so a
     * disconnected provider does not keep an app it no longer sees authorized.
     * Best effort by design: a provider that refuses or cannot be reached is
     * logged, and the connection the caller asked to remove is gone either way.
     */
    private revokeDeletedCredential;
    private createConfiguredConnectionSummary;
    private createStoredConnectionSummary;
    private createNoAuthConnectionSummary;
    private resolveMarketplaceSummary;
    private createMarketplaceConnectionSummary;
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
export declare function normalizeConnectionName(value: string | undefined): string;
export {};
